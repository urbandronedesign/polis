/** Asks for a folder with Windows' own window, for a Polis opened in a browser (`npm start`). The page only hears what was chosen. */

import { execFile } from 'node:child_process';
import { forPowerShell } from '../secrets';

const SCRIPT = `
Microsoft.PowerShell.Utility\\Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen' }
$owner.Show(); $owner.Activate()
$d = New-Object System.Windows.Forms.FolderBrowserDialog -Property @{ Description = $env:POLIS_ASK; ShowNewFolderButton = $true }
if ($d.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($d.SelectedPath))) }
$owner.Close()`;

let open = false;
export async function pickOnWindows(title: string, button: string): Promise<string | null> {
  if (open) throw new Error('Une fenêtre de choix est déjà ouverte, peut-être derrière le navigateur.');
  open = true;
  try {
    const out = await new Promise<string>((ok, no) => {
      execFile('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
        { env: { ...forPowerShell(), POLIS_ASK: `${title} (« ${button} » avec OK)` }, windowsHide: true, encoding: 'utf8' }, (e, text) => (e ? no(new Error('La fenêtre de choix n’a pas pu s’ouvrir.')) : ok(text)));
    });
    return out.trim() ? Buffer.from(out.trim(), 'base64').toString('utf8') : null;
  } finally {
    open = false;
  }
}
