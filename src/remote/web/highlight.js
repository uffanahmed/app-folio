// Small tokenizer for the web preview. It marks comments, strings, numbers, keywords, calls and variables.
// Languages are picked by file extension; anything unknown is shown as plain text.

const words = (list) => new Set(list.trim().split(/\s+/));

const C_KEYWORDS = `auto break case char const continue default do double else enum extern float for goto if inline int long
  register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false NULL`;
const JS_KEYWORDS = `break case catch class const continue debugger default delete do else export extends false finally for
  function if import in instanceof let new null return super switch this throw true try typeof undefined var void while with yield async await`;
const TS_EXTRA = `interface type enum implements namespace declare readonly private public protected abstract keyof satisfies
  never unknown any string number boolean symbol bigint infer override as`;
const PYTHON_KEYWORDS = `and as assert async await break class continue def del elif else except False finally for from global if
  import in is lambda None nonlocal not or pass raise return True try while with yield`;

const LANGUAGES = {
  javascript: {
    line: ['//'], block: true, quotes: ['`', '"', "'"], keywords: words(JS_KEYWORDS),
  },
  typescript: {
    line: ['//'], block: true, quotes: ['`', '"', "'"], keywords: words(`${JS_KEYWORDS} ${TS_EXTRA}`),
  },
  php: {
    line: ['//', '#'], block: true, quotes: ['"', "'"], vars: true, ci: true,
    keywords: words(`abstract and array as break callable case catch class clone const continue declare default die do echo else
      elseif empty enddeclare endfor endforeach endif endswitch endwhile enum extends final finally fn for foreach function global
      goto if implements include include_once instanceof insteadof interface isset list match namespace new or print private
      protected public readonly require require_once return static switch throw trait try unset use var while xor yield true
      false null self parent`),
  },
  c: { line: ['//'], block: true, quotes: ['"', "'"], keywords: words(C_KEYWORDS) },
  cpp: {
    line: ['//'], block: true, quotes: ['"', "'"],
    keywords: words(`${C_KEYWORDS} alignas alignof and asm catch class constexpr decltype delete dynamic_cast explicit export
      friend mutable namespace new noexcept not nullptr operator or private protected public reinterpret_cast static_assert
      static_cast template this thread_local throw typeid typename using virtual xor override final`),
  },
  csharp: {
    line: ['//'], block: true, quotes: ['"', "'"],
    keywords: words(`abstract as base bool break byte case catch char checked class const continue decimal default delegate do
      double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal
      is lock long namespace new null object operator out override params private protected public readonly ref return sbyte
      sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort
      using virtual void volatile while async await var yield record`),
  },
  java: {
    line: ['//'], block: true, quotes: ['"', "'"],
    keywords: words(`abstract assert boolean break byte case catch char class const continue default do double else enum extends
      final finally float for goto if implements import instanceof int interface long native new package private protected
      public return short static strictfp super switch synchronized this throw throws transient try void volatile while var
      record yield true false null`),
  },
  kotlin: {
    line: ['//'], block: true, quotes: ['"', "'"],
    keywords: words(`abstract as break class continue do else false for fun if in interface is null object package return super
      this throw true try typealias val var when while companion data enum inner open override private protected public internal
      sealed suspend lateinit const import`),
  },
  go: {
    line: ['//'], block: true, quotes: ['`', '"', "'"],
    keywords: words(`break case chan const continue default defer else fallthrough for func go goto if import interface map
      package range return select struct switch type var nil true false iota`),
  },
  rust: {
    line: ['//'], block: true, quotes: ['"', "'"],
    keywords: words(`as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod
      move mut pub ref return self Self static struct super trait true type unsafe use where while`),
  },
  swift: {
    line: ['//'], block: true, quotes: ['"', "'"],
    keywords: words(`actor async await break case catch class continue default defer deinit do else enum extension fallthrough
      false fileprivate for func guard if import in init inout internal is let nil open operator private protected public repeat
      rethrows return self Self static struct subscript super switch throw true try typealias var where while`),
  },
  python: {
    line: ['#'], quotes: ['"""', "'''", '"', "'"], keywords: words(PYTHON_KEYWORDS),
  },
  ruby: {
    line: ['#'], quotes: ['"', "'"],
    keywords: words(`alias and begin break case class def defined do else elsif end ensure false for if in module next nil not or
      redo rescue retry return self super then true undef unless until when while yield`),
  },
  shell: {
    line: ['#'], quotes: ['"', "'"],
    keywords: words(`if then else elif fi case esac for while until do done in function select return exit export local readonly
      unset echo source alias set shift trap eval exec true false`),
  },
  sql: {
    line: ['--'], block: true, quotes: ["'", '"'], backslash: false, ci: true,
    keywords: words(`select from where insert into values update set delete create table alter drop index view join inner left
      right outer full on as and or not null is in like between order by group having limit offset union all distinct primary
      key foreign references default unique constraint case when then else end exists count sum avg min max with returning`),
  },
  json: { quotes: ['"'], keywords: words('true false null') },
  css: { block: true, quotes: ['"', "'"] },
};

const LANGUAGE_BY_EXTENSION = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  php: 'php', phtml: 'php',
  c: 'c', h: 'c',
  cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', hxx: 'cpp',
  cs: 'csharp', java: 'java', kt: 'kotlin', kts: 'kotlin',
  go: 'go', rs: 'rust', swift: 'swift',
  py: 'python', pyw: 'python', rb: 'ruby',
  sh: 'shell', bash: 'shell', zsh: 'shell',
  sql: 'sql', json: 'json', css: 'css',
};

const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)[A-Za-z]*/y;
const WORD = /[A-Za-z_][A-Za-z0-9_]*/y;
const VARIABLE = /\$[A-Za-z_]\w*/y;
const CALL = /[ \t]*\(/y;

// Returns the language definition for a file name, or null when the file should stay plain text.
export function languageFor(fileName) {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  const name = LANGUAGE_BY_EXTENSION[fileName.slice(dot + 1).toLowerCase()];
  return name ? LANGUAGES[name] : null;
}

function endOfString(source, start, quote, language) {
  const n = source.length;
  let i = start + quote.length;
  while (i < n) {
    const char = source[i];
    if (char === '\\' && language.backslash !== false) {
      i += 2;
      continue;
    }
    if (source.startsWith(quote, i)) return i + quote.length;
    if (quote.length === 1 && char === '\n') return i;
    i += 1;
  }
  return n;
}

function tokenize(source, language) {
  const tokens = [];
  const add = (type, text) => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.type === type) last.text += text;
    else tokens.push({ type, text });
  };
  const n = source.length;
  let i = 0;
  while (i < n) {
    const lineMarker = language.line?.find((marker) => source.startsWith(marker, i));
    if (lineMarker) {
      const end = source.indexOf('\n', i);
      const stop = end < 0 ? n : end;
      add('com', source.slice(i, stop));
      i = stop;
      continue;
    }
    if (language.block && source.startsWith('/*', i)) {
      const end = source.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      add('com', source.slice(i, stop));
      i = stop;
      continue;
    }
    const quote = language.quotes.find((mark) => source.startsWith(mark, i));
    if (quote) {
      const stop = endOfString(source, i, quote, language);
      add('str', source.slice(i, stop));
      i = stop;
      continue;
    }
    const char = source[i];
    if (language.vars && char === '$') {
      VARIABLE.lastIndex = i;
      const match = VARIABLE.exec(source);
      if (match) {
        add('var', match[0]);
        i += match[0].length;
        continue;
      }
    }
    if (char >= '0' && char <= '9') {
      NUMBER.lastIndex = i;
      const match = NUMBER.exec(source);
      add('num', match[0]);
      i += match[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      WORD.lastIndex = i;
      const word = WORD.exec(source)[0];
      const end = i + word.length;
      const key = language.ci ? word.toLowerCase() : word;
      if (language.keywords?.has(key)) {
        add('kw', word);
      } else {
        CALL.lastIndex = end;
        add(CALL.test(source) ? 'fn' : '', word);
      }
      i = end;
      continue;
    }
    add('', char);
    i += 1;
  }
  return tokens;
}

// Splits highlighted tokens into lines, so the preview can number them.
export function highlightLines(source, language) {
  const lines = [[]];
  for (const token of tokenize(source, language)) {
    token.text.split('\n').forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ type: token.type, text: part });
    });
  }
  if (source.endsWith('\n')) lines.pop();
  return lines;
}
