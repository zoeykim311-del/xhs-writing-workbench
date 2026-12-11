export const icons = {
  home: '⌂',
  library: '▤',
  write: '✎',
  publish: '↗',
  remind: '✓',
  assets: '¥',
  import: '↥',
  plus: '+',
  search: '⌕',
  edit: '✎',
  trash: '×',
  arrow: '→',
  close: '×',
  calendar: '□',
}

export function Icon({ name }) {
  return <span className={`icon icon-${name}`} aria-hidden="true">{icons[name]}</span>
}
