/** Bind Monaco's incremental edits to a Y.Text shared CRDT document. */
export function bindYTextToMonaco(text, editor, model) {
  let applyingMonacoEdit = false;
  let applyingYjsEdit = false;

  if (model.getValue() !== text.toString()) model.setValue(text.toString());

  const onMonacoChange = (event) => {
    if (applyingYjsEdit) return;
    const changes = [...event.changes].sort((left, right) => right.rangeOffset - left.rangeOffset);
    applyingMonacoEdit = true;
    text.doc.transact(() => {
      for (const change of changes) {
        if (change.rangeLength) text.delete(change.rangeOffset, change.rangeLength);
        if (change.text) text.insert(change.rangeOffset, change.text);
      }
    }, "monaco-local");
    applyingMonacoEdit = false;
  };

  const applyYjsChange = () => {
    if (applyingMonacoEdit) return;
    const before = model.getValue();
    const after = text.toString();
    if (before === after) return;
    let prefix = 0;
    while (prefix < before.length && prefix < after.length && before.charCodeAt(prefix) === after.charCodeAt(prefix)) prefix += 1;
    let suffix = 0;
    while (suffix < before.length - prefix && suffix < after.length - prefix && before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)) suffix += 1;
    const edit = {
      range: {
        startLineNumber: model.getPositionAt(prefix).lineNumber,
        startColumn: model.getPositionAt(prefix).column,
        endLineNumber: model.getPositionAt(before.length - suffix).lineNumber,
        endColumn: model.getPositionAt(before.length - suffix).column,
      },
      text: after.slice(prefix, after.length - suffix),
      forceMoveMarkers: true,
    };
    applyingYjsEdit = true;
    editor.executeEdits("yjs-remote", [edit]);
    applyingYjsEdit = false;
  };

  const contentListener = model.onDidChangeContent(onMonacoChange);
  text.observe(applyYjsChange);
  return () => {
    contentListener.dispose();
    text.unobserve(applyYjsChange);
  };
}
