const COLOR = /^#[\da-f]{6}$/i;
const FALLBACK_SCHEME = {
  id: 'macos-default',
  label: 'macOS Default',
  description: 'Blue and purple accents inspired by macOS.',
  colors: {
    light: { primary: '#007AFF', secondary: '#5856D6' },
    dark: { primary: '#0A84FF', secondary: '#BF5AF2' },
  },
};

export const loadColorSchemes = async () => {
  let response;
  try {
    response = await fetch(new URL('../../color-schemes.json', import.meta.url));
  } catch (error) {
    return { schemes: [FALLBACK_SCHEME], errors: [`Could not load color-schemes.json: ${error.message}`] };
  }
  if (!response.ok) {
    return { schemes: [FALLBACK_SCHEME], errors: [`Could not load color-schemes.json: HTTP ${response.status}`] };
  }

  let raw;
  try {
    raw = await response.json();
  } catch (error) {
    return { schemes: [FALLBACK_SCHEME], errors: [`Invalid color-schemes.json: ${error.message}`] };
  }
  if (!Array.isArray(raw?.schemes)) {
    return { schemes: [FALLBACK_SCHEME], errors: ['Color scheme JSON must contain a schemes array.'] };
  }

  const schemes = [];
  const errors = [];
  raw.schemes.forEach((scheme, index) => {
    const valid = scheme
      && typeof scheme.id === 'string'
      && typeof scheme.label === 'string'
      && typeof scheme.description === 'string'
      && ['light', 'dark'].every((appearance) =>
        ['primary', 'secondary'].every((key) => COLOR.test(scheme.colors?.[appearance]?.[key] ?? '')),
      );
    if (valid) schemes.push(scheme);
    else errors.push(`Color scheme ${index + 1} needs an id, label, description, and light/dark primary and secondary hex colors.`);
  });

  if (!schemes.length) {
    return { schemes: [FALLBACK_SCHEME], errors: [...errors, 'Using the built-in macOS Default scheme instead.'] };
  }
  return { schemes, errors };
};

export const applyAppearance = (settings, schemes) => {
  const root = document.documentElement;
  root.dataset.density = ['comfortable', 'default', 'compact'].includes(settings.density)
    ? settings.density
    : 'default';

  const scheme = schemes.find((item) => item.id === settings.colorScheme) ?? schemes[0] ?? FALLBACK_SCHEME;
  if (!scheme) return;

  const appearance = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  root.style.setProperty('--primary', scheme.colors[appearance].primary);
  root.style.setProperty('--secondary', scheme.colors[appearance].secondary);
};
