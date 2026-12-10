const test = require("node:test");
const assert = require("node:assert/strict");
const { inflateRawSync } = require("node:zlib");
const Y = require("yjs");
const { safePath, languageFor, makeDoc } = require("./sharedProjectRoutes");
const { makeZip, crc32 } = require("./zipArchive");

test("shared project paths reject traversal and normalize Windows separators", () => {
  assert.equal(safePath("src\\components\\app.jsx"), "src/components/app.jsx");
  assert.equal(safePath("../secret.txt"), null);
  assert.equal(safePath("/rooted.txt"), null);
  assert.equal(safePath("src//file.js"), null);
  assert.equal(safePath("C:\\temp\\file.js"), null);
});

test("file extension selects editor language and Yjs docs hold text state", () => {
  assert.equal(languageFor("src/main.tsx"), "typescript");
  assert.equal(languageFor("README.unknown"), "plaintext");
  const doc = makeDoc("persistent content");
  const restored = new Y.Doc();
  Y.applyUpdate(restored, Y.encodeStateAsUpdate(doc));
  assert.equal(restored.getText("content").toString(), "persistent content");
  doc.destroy(); restored.destroy();
});

test("project export is a readable ZIP with intact file and directory entries", () => {
  const archive = makeZip({ "src/index.js": "export default 42;", "README.md": "A project" }, ["src"]);
  assert.equal(archive.readUInt32LE(0), 0x04034b50);
  const firstNameLength = archive.readUInt16LE(26);
  const firstCompressedLength = archive.readUInt32LE(18);
  const firstPayloadStart = 30 + firstNameLength;
  assert.equal(archive.subarray(firstPayloadStart, firstPayloadStart + firstCompressedLength).length, firstCompressedLength);

  const localEntries = [];
  let offset = 0;
  while (archive.readUInt32LE(offset) === 0x04034b50) {
    const method = archive.readUInt16LE(offset + 8);
    const crc = archive.readUInt32LE(offset + 14);
    const compressedLength = archive.readUInt32LE(offset + 18);
    const uncompressedLength = archive.readUInt32LE(offset + 22);
    const nameLength = archive.readUInt16LE(offset + 26);
    const extraLength = archive.readUInt16LE(offset + 28);
    const name = archive.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const dataStart = offset + 30 + nameLength + extraLength;
    const compressed = archive.subarray(dataStart, dataStart + compressedLength);
    const content = method === 8 ? inflateRawSync(compressed) : compressed;
    assert.equal(content.length, uncompressedLength);
    assert.equal(crc32(content), crc);
    localEntries.push([name, content.toString("utf8")]);
    offset = dataStart + compressedLength;
  }
  assert.deepEqual(localEntries, [["src/", ""], ["src/index.js", "export default 42;"], ["README.md", "A project"]]);
  assert.equal(archive.readUInt32LE(offset), 0x02014b50);
});
