/**
 * Runs a program that reads a stranger's file inside a Windows AppContainer: the box Windows gives to Store apps, here
 * with no permission at all. The system itself then refuses it the network (internet, shared folders, other programs of
 * this computer) and the user's files; it sees Program Files, Windows and one working folder. Each run has a box of its
 * own, deleted afterwards: nothing passes from one file to the next.
 * Still readable: much of the user's registry (HKCU\Environment among it), as for any Store app. The stricter box
 * ("less privileged") closes it, but Blender does not start there; giving back the one permission it needs,
 * registryRead, opens those same keys again. Tried in December 2026 with Blender 5.2.
 * A job object holds its memory, forbids it to start other programs, keeps it from the clipboard and the windows of
 * others, and ends it when this process ends.
 *
 * Windows only. There is no weaker fallback: elsewhere, or if the box cannot be made, nothing is started.
 */

import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CSHARP = String.raw`
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;

public static class PolisBox {
  const string USERENV = "userenv.dll", KERNEL = "kernel32.dll";
  [DllImport(USERENV, CharSet = CharSet.Unicode)] static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);
  [DllImport(USERENV, CharSet = CharSet.Unicode)] static extern int DeleteAppContainerProfile(string name);
  [DllImport(USERENV, CharSet = CharSet.Unicode)] static extern int CreateAppContainerProfile(string name, string title, string about, IntPtr caps, int count, out IntPtr sid);
  [DllImport("advapi32.dll")] static extern IntPtr FreeSid(IntPtr sid);
  [DllImport(KERNEL, SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
  [DllImport(KERNEL, SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr a, IntPtr b);
  [DllImport(KERNEL, SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcessW(string exe, StringBuilder line, IntPtr pa, IntPtr ta, bool inherit, uint flags, string env, string dir, ref StartupEx si, out Info pi);
  [DllImport(KERNEL, SetLastError = true)] static extern IntPtr CreateJobObjectW(IntPtr a, IntPtr name);
  [DllImport(KERNEL, SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits l, int size);
  [DllImport(KERNEL, SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref uint flags, int size);
  [DllImport(KERNEL, SetLastError = true)] static extern bool TerminateJobObject(IntPtr job, uint code);
  [DllImport(KERNEL, SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr job, int kind, ref Limits l, int size, IntPtr back);
  [DllImport(KERNEL, SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr p);
  [DllImport(KERNEL, SetLastError = true)] static extern uint ResumeThread(IntPtr t);
  [DllImport(KERNEL, SetLastError = true)] static extern bool TerminateProcess(IntPtr p, uint code);
  [DllImport(KERNEL, SetLastError = true)] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport(KERNEL, SetLastError = true)] static extern bool GetExitCodeProcess(IntPtr p, out uint code);
  [DllImport(KERNEL)] static extern IntPtr GetStdHandle(int n);
  [DllImport(KERNEL, SetLastError = true)] static extern bool SetHandleInformation(IntPtr h, uint mask, uint flags);

  [StructLayout(LayoutKind.Sequential)] struct Capabilities { public IntPtr Sid; public IntPtr List; public uint Count; public uint Reserved; }
  [StructLayout(LayoutKind.Sequential)] struct Info { public IntPtr Process, Thread; public int Pid, Tid; }
  [StructLayout(LayoutKind.Sequential)] struct StartupEx {
    public int cb; public IntPtr r1, desktop, title; public int x, y, xs, ys, xc, yc, fill, flags; public short show, r2; public IntPtr r3, input, output, error; public IntPtr Attributes;
  }
  [StructLayout(LayoutKind.Sequential)] struct Limits {
    public long ProcessTime, JobTime; public uint Flags; public UIntPtr MinSet, MaxSet; public uint Processes; public UIntPtr Affinity; public uint Priority, Scheduling;
    public ulong io1, io2, io3, io4, io5, io6; public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
  }

  static void Check(bool ok) { if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }

  const string NAME = "polis.lecteur";
  static volatile bool gone;

  static bool Alive(string pid) {
    try { using (System.Diagnostics.Process.GetProcessById(int.Parse(pid))) return true; } catch (ArgumentException) { return false; }
  }

  /** Boxes whose server is gone (a crash ends this process at once, before it can tidy up), or a day old; and the lasting one of earlier versions. Only those titled Polis. */
  static void Sweep() {
    var packages = new System.IO.DirectoryInfo(System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Packages"));
    if (!packages.Exists) return;
    foreach (var d in packages.GetDirectories(NAME + "*")) {
      var m = System.Text.RegularExpressions.Regex.Match(d.Name, "^polis\\.lecteur\\.([0-9]{1,9})\\.[0-9a-f]{32}$");
      if (d.Name != NAME && !(m.Success && (!Alive(m.Groups[1].Value) || d.CreationTimeUtc < DateTime.UtcNow.AddDays(-1)))) continue;
      IntPtr sid;
      if (DeriveAppContainerSidFromAppContainerName(d.Name, out sid) != 0) continue;
      var key = "Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppContainer\\Mappings\\" + new SecurityIdentifier(sid);
      FreeSid(sid);
      using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key)) if (k == null || (k.GetValue("DisplayName") as string) != "Polis") continue;
      DeleteAppContainerProfile(d.Name);
    }
  }

  public static int Run(string exe, string line, string dir, string env, long memory, int seconds) {
    try { Sweep(); } catch (Exception) { /* next time */ }
    IntPtr sid;
    string name = NAME + "." + Environment.GetEnvironmentVariable("BOX_SERVER") + "." + Guid.NewGuid().ToString("N");
    int hr = CreateAppContainerProfile(name, "Polis", "Lecture de fichiers .blend", IntPtr.Zero, 0, out sid);
    if (hr != 0) throw new Exception("0x" + hr.ToString("X8"));
    IntPtr list = IntPtr.Zero, caps = IntPtr.Zero, handles = IntPtr.Zero;
    // Closed only by the end of this process: the job then ends whatever is left in it.
    IntPtr job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
    Check(job != IntPtr.Zero);
    // The server closes this to stop everything, and so does its end. What was running is ended, then all is tidied up below.
    var watch = new System.Threading.Thread(() => { Console.OpenStandardInput().ReadByte(); gone = true; TerminateJobObject(job, 9); });
    watch.IsBackground = true;
    watch.Start();
    try {
      var folder = new System.IO.DirectoryInfo(dir);
      var acl = folder.GetAccessControl();
      acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid), FileSystemRights.Modify, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
      folder.SetAccessControl(acl);

      var limits = new Limits();
      // Memory of the job, one process, no error window, end with the job.
      limits.Flags = 0x200 | 0x8 | 0x400 | 0x2000;
      limits.Processes = 1;
      limits.JobMemory = (UIntPtr)(ulong)memory;
      Check(SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits)));
      // Handles of other programs, clipboard both ways, system and screen settings, shared names, desktops, closing Windows, typing.
      uint ui = 0x1FF;
      Check(SetInformationJobObject(job, 4, ref ui, 4));

      IntPtr size = IntPtr.Zero;
      InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref size);
      list = Marshal.AllocHGlobal(size);
      Check(InitializeProcThreadAttributeList(list, 2, 0, ref size));
      var c = new Capabilities(); c.Sid = sid;
      caps = Marshal.AllocHGlobal(Marshal.SizeOf(c));
      Marshal.StructureToPtr(c, caps, false);
      Check(UpdateProcThreadAttribute(list, 0, (IntPtr)0x20009, caps, (IntPtr)Marshal.SizeOf(c), IntPtr.Zero, IntPtr.Zero));
      IntPtr output = GetStdHandle(-11);
      Check(SetHandleInformation(output, 1, 1));
      handles = Marshal.AllocHGlobal(IntPtr.Size);
      Marshal.WriteIntPtr(handles, output);
      Check(UpdateProcThreadAttribute(list, 0, (IntPtr)0x20002, handles, (IntPtr)IntPtr.Size, IntPtr.Zero, IntPtr.Zero));

      var si = new StartupEx();
      si.cb = Marshal.SizeOf(si); si.flags = 0x100; si.output = output; si.error = output; si.Attributes = list;
      Info pi;
      // Stopped at birth, its own environment, no window, extended start.
      Check(CreateProcessW(exe, new StringBuilder(line), IntPtr.Zero, IntPtr.Zero, true, 0x4 | 0x400 | 0x08000000 | 0x80000, env, dir, ref si, out pi));
      if (!AssignProcessToJobObject(job, pi.Process)) {
        int why = Marshal.GetLastWin32Error();
        TerminateProcess(pi.Process, 1);
        throw new Win32Exception(why);
      }
      if (gone) TerminateJobObject(job, 9);
      ResumeThread(pi.Thread);
      uint code = 258;
      if (WaitForSingleObject(pi.Process, (uint)seconds * 1000) != 0) { TerminateProcess(pi.Process, 258); WaitForSingleObject(pi.Process, 5000); }
      else GetExitCodeProcess(pi.Process, out code);
      QueryInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits), IntPtr.Zero);
      Console.WriteLine();
      Console.WriteLine("BOX:END=" + code + ",PEAK=" + limits.PeakJob);
      return 0;
    } finally {
      Marshal.FreeHGlobal(list); Marshal.FreeHGlobal(caps); Marshal.FreeHGlobal(handles);
      FreeSid(sid);
      DeleteAppContainerProfile(name);
    }
  }
}
`;

/**
 * Everything variable comes through the environment, never in the text of the command. `Add-Type` by its full name:
 * by the short one, PowerShell first reads every module installed on the computer, up to minutes where there are many.
 */
const LAUNCHER = `$ErrorActionPreference='Stop'
Microsoft.PowerShell.Utility\\Add-Type -TypeDefinition @'
${CSHARP}
'@
try { exit [PolisBox]::Run($env:BOX_EXE,$env:BOX_LINE,$env:BOX_DIR,$env:BOX_ENV.Replace([char]10,[char]0)+[char]0,[long]$env:BOX_MEMORY,[int]$env:BOX_SECONDS) } catch { [Console]::WriteLine(); [Console]::WriteLine('BOX:FAILED '+$_.Exception.Message); exit 8 }`;

/** One argument as Windows programs read it back. */
export const quoted = (a: string): string => (/^[\w./:\\-]+$/.test(a) ? a : `"${a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`);

export interface BoxResult {
  /** Null: the box could not be made, and nothing was started. */
  code: number | null;
  log: string;
  /** Most memory held at once, bytes. */
  peak: number;
}

export interface BoxOptions {
  exe: string;
  args: string[];
  /** The one folder it may write to. Must hold nothing else. */
  dir: string;
  env: Record<string, string>;
  memory: number;
  seconds: number;
  signal?: AbortSignal;
}

export const canBox = process.platform === 'win32';

/** In each folder of ours: `sweep` in blender.ts may delete it a day later. */
export const MARK = '.polis';

/**
 * Deletes the working folder, trying for about two seconds. Not `maxRetries` of `rm`: it starts over at each level of
 * the folder, and a refusal by Windows then holds the answer back for minutes. What is left goes with `sweep`.
 */
export async function discard(dir: string, tries = 10): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((r) => { setTimeout(r, 200); });
    if (await rm(dir, { recursive: true, force: true }).then(() => true, () => false)) return true;
  }
  return false;
}

export async function runBoxed(options: BoxOptions): Promise<BoxResult> {
  if (!canBox) return { code: null, log: '', peak: 0 };
  // Not in the box's folder: run as administrator, .NET compiles in a locked folder of its own, and opening the folder
  // around it to the box takes away its last permissions. Nobody could then delete it.
  const temp = await mkdtemp(path.join(tmpdir(), 'polis-blender-'));
  try {
    await writeFile(path.join(temp, MARK), '');
    return await launch(options, temp);
  } finally {
    await discard(temp);
  }
}

function launch({ exe, args, dir, env, memory, seconds, signal }: BoxOptions, temp: string): Promise<BoxResult> {
  const root = process.env.SystemRoot ?? 'C:\\Windows';
  return new Promise((resolve, reject) => {
    const p = spawn(path.join(root, 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', LAUNCHER], {
      cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        SystemRoot: root, SystemDrive: process.env.SystemDrive, windir: root, TEMP: temp, TMP: temp,
        BOX_SERVER: String(process.pid), BOX_EXE: exe, BOX_LINE: [exe, ...args].map(quoted).join(' '), BOX_DIR: dir, BOX_MEMORY: String(memory), BOX_SECONDS: String(seconds),
        // Without LOCALAPPDATA, Windows does not start anything in a box.
        BOX_ENV: Object.entries({ LOCALAPPDATA: dir, ...env }).map(([k, v]) => `${k}=${v}\n`).join(''),
      },
    });
    let log = '';
    p.stdout.on('data', (c: Buffer) => { log = (log + c.toString('utf8')).slice(-40_000); });
    p.stdin.on('error', () => {});
    // Asked first, so that the box is deleted too.
    let late: NodeJS.Timeout | undefined;
    const kill = () => {
      p.stdin.end();
      late ??= setTimeout(() => p.kill(), 20_000);
    };
    signal?.addEventListener('abort', kill, { once: true });
    if (signal?.aborted) kill();
    p.on('error', reject);
    p.on('close', () => {
      clearTimeout(late);
      signal?.removeEventListener('abort', kill);
      const end = /BOX:END=(\d+),PEAK=(\d+)\s*$/.exec(log);
      resolve({ code: end ? Number(end[1]) : null, log, peak: end ? Number(end[2]) : 0 });
    });
  });
}
