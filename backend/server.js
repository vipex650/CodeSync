const express = require("express");
const http = require("http");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const requiredEnvironmentVariables = [
  "DB_HOST",
  "DB_PORT",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "JWT_SECRET",
];
const missingEnvironmentVariables = requiredEnvironmentVariables.filter(
  (name) => typeof process.env[name] !== "string" || !process.env[name].trim()
);
if (missingEnvironmentVariables.length) {
  console.error(
    `Missing required backend environment variables: ${missingEnvironmentVariables.join(", ")}. Configure backend/.env using backend/.env.example.`
  );
  process.exit(1);
}

const pool = require("./db");
const authMiddleware = require("./middleware/authMiddleware");
const { USERNAME_PATTERN, normalizeUsername, usernameSearchPattern } = require("./usernames");

const app = express();

app.use(cors());
app.use(express.json({ limit: "3mb" }));

const httpServer = http.createServer(app);
const io = new Server(httpServer, { cors: { origin: true } });

// Test backend
app.get("/", (req, res) => {
  res.json({
    message: "CodeSync Backend is running",
  });
});

// Test PostgreSQL connection
app.get("/api/db-test", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");

    res.json({
      message: "CodeSync database connected successfully",
      databaseTime: result.rows[0].now,
    });
  } catch (error) {
    console.error("Database connection error:", error.message);

    res.status(500).json({
      message: "Database connection failed",
    });
  }
});

// Signup
app.post("/api/auth/signup", async (req, res) => {
  try {
    const { name, username: submittedUsername, email, password } = req.body;
    const username = normalizeUsername(submittedUsername);

    // Check empty fields
    if (!name || !email || !password || !username) {
      return res.status(400).json({
        message: "Name, username, email and password are required",
      });
    }
    if (!USERNAME_PATTERN.test(username)) return res.status(400).json({ message: "Username must be 3–24 characters, start with a letter, and contain only letters, numbers, and underscores." });

    // Check whether email already exists
    const existingUser = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [email.toLowerCase()]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        message: "An account with this email already exists",
      });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Save user
    const result = await pool.query(
      `INSERT INTO users (name, username, email, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, username, email, created_at`,
      [name.trim(), username, email.toLowerCase().trim(), passwordHash]
    );

    res.status(201).json({
      message: "CodeSync account created successfully",
      user: result.rows[0],
    });
  } catch (error) {
    if (error.code === "23505" && String(error.constraint || "").includes("username")) return res.status(409).json({ message: "That username is already taken." });
    console.error("Signup error:", error);

    res.status(500).json({
      message: "Something went wrong while creating the account",
    });
  }
});

// Login
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // Check empty fields
    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    // Find user
    const result = await pool.query(
      "SELECT * FROM users WHERE email = $1",
      [email.toLowerCase().trim()]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const user = result.rows[0];

    // Compare entered password with stored hash
    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    // Create JWT
    const token = jwt.sign(
      {
        userId: user.id,
        email: user.email,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    res.json({
      message: "Login successful",
      token,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
      message: "Something went wrong while logging in",
    });
  }
});


// Get currently logged-in user
app.get("/api/auth/me", authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, username, email, created_at
       FROM users
       WHERE id = $1`,
      [req.user.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    res.json({
      user: result.rows[0],
    });
  } catch (error) {
    console.error("Get user error:", error);

    res.status(500).json({
      message: "Something went wrong",
    });
  }
});

app.get("/api/users/search", authMiddleware, async (req, res) => {
  const pattern = usernameSearchPattern(req.query.username);
  if (!pattern) return res.json({ users: [] });
  try {
    const result = await pool.query(`SELECT id,username,name FROM users
      WHERE id<>$1 AND lower(username) LIKE $2 ORDER BY username LIMIT 10`,
    [req.user.userId, pattern]);
    res.json({ users: result.rows });
  } catch (error) {
    console.error("Search users error:", error.message);
    res.status(500).json({ message: "Could not search CodeSync users." });
  }
});

app.patch("/api/auth/username", authMiddleware, async (req, res) => {
  const username = normalizeUsername(req.body?.username);
  if (!USERNAME_PATTERN.test(username)) return res.status(400).json({ message: "Username must be 3–24 characters, start with a letter, and contain only letters, numbers, and underscores." });
  try {
    const result = await pool.query(`UPDATE users SET username=$1 WHERE id=$2 RETURNING id,name,username,email,created_at`, [username, req.user.userId]);
    if (!result.rowCount) return res.status(404).json({ message: "User not found." });
    res.json({ user: result.rows[0] });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ message: "That username is already taken." });
    console.error("Update username error:", error.message);
    res.status(500).json({ message: "Could not update your username." });
  }
});

require("./roomRoutes")({ app, pool, io });
require("./invitations").createInvitationRoutes({ app, pool });
require("./sharedProjectRoutes").createSharedProjectRoutes({ app, pool, io });

const PORT = process.env.PORT || 5000;

app.locals.initializeRooms().then(() => app.locals.initializeInvitations()).then(() => app.locals.initializeSharedProjects()).then(() => {
  httpServer.listen(PORT, () => {
    console.log(`CodeSync server running on http://localhost:${PORT}`);
  });
}).catch((error) => {
  console.error("Could not initialize Code Rooms:", error.message);
  process.exitCode = 1;
});
