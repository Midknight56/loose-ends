"""Run one command under a hard memory cap and a time limit. Windows enforces the cap; the guard kills on time.

usage: python tools/guard.py [--mem-mb 1500] [--secs 60] -- <command> [args...]
       python tools/guard.py --selftest [<python to use for the child>]

Why: on 3 Dec 2026 one Relate path query took 60.6 GB in under 60 seconds on this PC. A time limit alone was not
enough. Every Relate test, of every builder, runs through this file.

How: the command starts suspended inside a Windows Job Object that has a memory limit for the whole job and
"kill on close". Every child of the command is in the job too (a venv's python.exe is only a launcher: the real
interpreter is its child, and a guard that watches one process sees 4 MB). When the job passes the cap, Windows
refuses the allocation and the process fails. When the time limit passes, the guard ends the whole job.

Exit code: the command's own code, or 99 when the guard ended it for time. The peak memory of the job is printed.
"""
import ctypes
import ctypes.wintypes as wt
import subprocess
import sys
import time

_k32 = ctypes.WinDLL('kernel32', use_last_error=True)
_nt = ctypes.WinDLL('ntdll')


class _Basic(ctypes.Structure):
    _fields_ = [('PerProcessUserTimeLimit', ctypes.c_longlong), ('PerJobUserTimeLimit', ctypes.c_longlong),
                ('LimitFlags', wt.DWORD), ('MinimumWorkingSetSize', ctypes.c_size_t),
                ('MaximumWorkingSetSize', ctypes.c_size_t), ('ActiveProcessLimit', wt.DWORD),
                ('Affinity', ctypes.c_size_t), ('PriorityClass', wt.DWORD), ('SchedulingClass', wt.DWORD)]


class _Io(ctypes.Structure):
    _fields_ = [(n, ctypes.c_ulonglong) for n in ('ReadOperationCount', 'WriteOperationCount', 'OtherOperationCount',
                                                  'ReadTransferCount', 'WriteTransferCount', 'OtherTransferCount')]


class _Extended(ctypes.Structure):
    _fields_ = [('BasicLimitInformation', _Basic), ('IoInfo', _Io), ('ProcessMemoryLimit', ctypes.c_size_t),
                ('JobMemoryLimit', ctypes.c_size_t), ('PeakProcessMemoryUsed', ctypes.c_size_t),
                ('PeakJobMemoryUsed', ctypes.c_size_t)]


_EXTENDED_INFO = 9
_LIMIT_JOB_MEMORY = 0x200
_KILL_ON_JOB_CLOSE = 0x2000
_CREATE_SUSPENDED = 0x4

_k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wt.LPCWSTR]
_k32.CreateJobObjectW.restype = wt.HANDLE
_k32.SetInformationJobObject.argtypes = [wt.HANDLE, ctypes.c_int, ctypes.c_void_p, wt.DWORD]
_k32.SetInformationJobObject.restype = wt.BOOL
_k32.QueryInformationJobObject.argtypes = [wt.HANDLE, ctypes.c_int, ctypes.c_void_p, wt.DWORD, ctypes.c_void_p]
_k32.QueryInformationJobObject.restype = wt.BOOL
_k32.AssignProcessToJobObject.argtypes = [wt.HANDLE, wt.HANDLE]
_k32.AssignProcessToJobObject.restype = wt.BOOL
_k32.TerminateJobObject.argtypes = [wt.HANDLE, wt.UINT]
_k32.TerminateJobObject.restype = wt.BOOL
_k32.CloseHandle.argtypes = [wt.HANDLE]
_nt.NtResumeProcess.argtypes = [wt.HANDLE]


def _peak_mb(job):
    info = _Extended()
    if not _k32.QueryInformationJobObject(job, _EXTENDED_INFO, ctypes.byref(info), ctypes.sizeof(info), None):
        return 0.0
    return info.PeakJobMemoryUsed / (1024 * 1024)


def run(cmd, mem_mb=1500, secs=60):
    """Return (exit code, peak MB of the whole job, reason or None)."""
    job = _k32.CreateJobObjectW(None, None)
    if not job:
        raise OSError(ctypes.get_last_error(), 'CreateJobObjectW failed')
    info = _Extended()
    info.BasicLimitInformation.LimitFlags = _LIMIT_JOB_MEMORY | _KILL_ON_JOB_CLOSE
    info.JobMemoryLimit = mem_mb * 1024 * 1024
    if not _k32.SetInformationJobObject(job, _EXTENDED_INFO, ctypes.byref(info), ctypes.sizeof(info)):
        raise OSError(ctypes.get_last_error(), 'SetInformationJobObject failed')
    proc = subprocess.Popen(cmd, creationflags=_CREATE_SUSPENDED)
    if not _k32.AssignProcessToJobObject(job, int(proc._handle)):
        proc.kill()
        raise OSError(ctypes.get_last_error(), 'AssignProcessToJobObject failed; the command was not started')
    _nt.NtResumeProcess(int(proc._handle))
    start, reason = time.monotonic(), None
    while proc.poll() is None:
        if time.monotonic() - start > secs:
            reason = f'time passed the limit of {secs} s'
            _k32.TerminateJobObject(job, 99)
            proc.wait(timeout=20)
            break
        time.sleep(0.1)
    peak = _peak_mb(job)
    code = 99 if reason else proc.returncode
    if not reason and peak >= mem_mb * 0.97:
        reason = f'the job reached the memory cap of {mem_mb} MB (Windows refused more)'
    _k32.CloseHandle(job)
    if reason:
        print(f'GUARD: {reason}. Peak {peak:.0f} MB after {time.monotonic() - start:.1f} s.', file=sys.stderr, flush=True)
    return code, peak, reason


def selftest(python):
    """Prove the guard holds, with the given python (use a venv's python.exe to prove the launcher case)."""
    hog = [python, '-c', 'import time\nx = []\nwhile True:\n    x.append(bytearray(40 * 1024 * 1024)); time.sleep(0.02)']
    code, peak, reason = run(hog, mem_mb=600, secs=30)
    ok1 = code != 0 and peak < 700 and reason is not None
    print(f'memory test: exit {code}, peak {peak:.0f} MB, reason: {reason}, {"PASS" if ok1 else "FAIL"}')
    nap = [python, '-c', 'import time; time.sleep(60)']
    t = time.monotonic()
    code, peak, reason = run(nap, mem_mb=600, secs=2)
    ok2 = code == 99 and time.monotonic() - t < 10
    print(f'time test: exit {code} after {time.monotonic() - t:.1f} s, {"PASS" if ok2 else "FAIL"}')
    time.sleep(1.0)
    left = subprocess.run(['powershell', '-NoProfile', '-Command',
                           "@(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*time.sleep(60)*' -and $_.Name -like 'python*' }).Count"],
                          capture_output=True, text=True).stdout.strip()
    ok3 = left == '0'
    print(f'no child left alive after the time stop: {left} left, {"PASS" if ok3 else "FAIL"}')
    code, peak, reason = run([python, '-c', 'print("ok")'], mem_mb=600, secs=10)
    ok4 = code == 0 and reason is None
    print(f'normal run: exit {code}, peak {peak:.0f} MB, {"PASS" if ok4 else "FAIL"}')
    return 0 if ok1 and ok2 and ok3 and ok4 else 1


def main():
    args = sys.argv[1:]
    if args[:1] == ['--selftest']:
        return selftest(args[1] if len(args) > 1 else sys.executable)
    mem_mb, secs = 1500, 60
    while args and args[0] != '--':
        if args[0] == '--mem-mb':
            mem_mb = int(args[1]); args = args[2:]
        elif args[0] == '--secs':
            secs = int(args[1]); args = args[2:]
        else:
            print(__doc__); return 2
    cmd = args[1:]
    if not cmd:
        print(__doc__); return 2
    code, peak, reason = run(cmd, mem_mb=mem_mb, secs=secs)
    print(f'guard: exit {code}, peak {peak:.0f} MB', file=sys.stderr, flush=True)
    return code


if __name__ == '__main__':
    sys.exit(main())
