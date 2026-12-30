const { getQuickJS, shouldInterruptAfterDeadline } = require('quickjs-emscripten');

async function applyRenameScript(source, items) {
  if (source.length > 10000) throw new Error('JavaScript rule is limited to 10,000 characters.');
  const quickJS = await getQuickJS();
  const program = `
    (() => {
      const rename = new Function('name', 'entry', 'index', ${JSON.stringify(source)});
      const items = ${JSON.stringify(items)};
      return JSON.stringify(items.map((item, index) => {
        const result = rename(item.after, Object.freeze(item.entry), index);
        if (typeof result !== 'string') throw new TypeError('The script must return a filename string.');
        return result;
      }));
    })()
  `;
  let names;
  try {
    const result = quickJS.evalCode(program, {
      memoryLimitBytes: 32 * 1024 * 1024,
      maxStackSizeBytes: 512 * 1024,
      shouldInterrupt: shouldInterruptAfterDeadline(Date.now() + 1000),
    });
    names = JSON.parse(result);
  } catch (error) {
    throw new Error(`JavaScript rule failed: ${error.message}`);
  }
  if (!Array.isArray(names) || names.length !== items.length || !names.every((name) => typeof name === 'string')) {
    throw new Error('JavaScript rule must return one filename string for each item.');
  }
  return names;
}

module.exports = { applyRenameScript };
