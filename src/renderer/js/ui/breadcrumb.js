import { el } from '../dom.js';
import { state } from '../state.js';
import { svg } from './icons.js';
import { virtualTitle } from '../utils/virtual-views.js';

// "/Users/me" -> [{ name: '/', path: '/' }, { name: 'Users', path: '/Users' }, { name: 'me', path: '/Users/me' }]
const crumbsFor = (dirPath) => {
  const parts = dirPath.split('/').filter(Boolean);
  return [
    { name: '/', path: '/' },
    ...parts.map((name, i) => ({ name, path: `/${parts.slice(0, i + 1).join('/')}` })),
  ];
};

export const renderBreadcrumb = () => {
  const virtual = state.search?.virtual;
  const crumbs = virtual ? [{ name: virtualTitle(virtual) ?? virtual, path: '' }] : crumbsFor(state.path);
  const nodes = [];
  crumbs.forEach((crumb, i) => {
    if (i > 0) {
      const sep = document.createElement('span');
      sep.className = 'crumb-sep';
      sep.innerHTML = svg('chevron');
      nodes.push(sep);
    }
    const btn = document.createElement('button');
    btn.className = 'crumb';
    btn.classList.toggle('current', i === crumbs.length - 1);
    btn.dataset.path = crumb.path;
    btn.title = crumb.path;
    btn.textContent = crumb.name;
    nodes.push(btn);
  });
  el.breadcrumb.replaceChildren(...nodes);
  // Keep the deepest folder visible when the path is longer than the bar.
  el.breadcrumb.scrollLeft = el.breadcrumb.scrollWidth;
};
