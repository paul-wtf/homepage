export interface Tool {
  label: string;
  value: string;
}

export const tools: Tool[] = [
  { label: 'OS',        value: 'NixOS' },
  { label: 'WM',        value: 'Hyprland' },
  { label: 'Bar/Shell', value: 'Quickshell' },
  { label: 'Shell',     value: 'fish' },
  { label: 'Editor',    value: 'Neovim' },
  { label: 'Terminal',  value: 'kitty' },
  { label: 'Browser',   value: 'Brave' },
  { label: 'Music',     value: 'Tidal' }
];

export const palette = [
  '#333333', '#5f8787', '#fbcb97', '#e78a53',
  '#888888', '#999999', '#aaaaaa', '#c1c1c1'
];

export const nixLogo = [
  '  \\  \\ //',
  ' ==\\__\\/ //',
  '   //   \\//',
  '==//     //==',
  ' //\\___//',
  '// /\\  \\==',
  '  // \\  \\'
];
