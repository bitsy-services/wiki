---
title: "Checking Spectre and Meltdown Mitigations"
weight: 50
---

On Linux, `grep . /sys/devices/system/cpu/vulnerabilities/*` prints one line for each hardware vulnerability the kernel knows about: `Not affected`, `Vulnerable`, or `Mitigation:` followed by the defence the kernel is using. On Windows, Microsoft's SpeculationControl PowerShell module reports, for each issue, whether the hardware supports the mitigation and whether Windows has it enabled. The defences these reports name, against [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre), [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) and their relatives, are explained on [Spectre and Meltdown Mitigations](/wiki/cs/speculative-execution/transient-execution/mitigations). Booting Linux with `mitigations=off` switches them off, which the kernel's documentation allows when every program on the machine comes from a trusted source and runs no untrusted code.

## Linux

The kernel reports each vulnerability in a file under `/sys/devices/system/cpu/vulnerabilities/`, and `grep .` prints the files with their names:

```bash
grep . /sys/devices/system/cpu/vulnerabilities/*
```

The documented values are `Not affected`, `Vulnerable`, and `Mitigation:` followed by the defence in use. Example lines, with strings from the kernel documentation:

```text
/sys/devices/system/cpu/vulnerabilities/meltdown:Not affected
/sys/devices/system/cpu/vulnerabilities/mds:Not affected
/sys/devices/system/cpu/vulnerabilities/spectre_v1:Mitigation: usercopy/swapgs barriers and __user pointer sanitization
```

`Not affected` means the processor does not have the flaw, as on the processors whose hardware [withholds a faulting load's data](/wiki/cs/speculative-execution/transient-execution/mitigations#fixed-in-silicon), and the kernel skips that mitigation. The `spectre_v1` line names the kernel's own defences against Spectre variant 1: [barriers](/wiki/cs/speculative-execution/transient-execution/mitigations#stop-speculation) on its copies from user memory and on kernel entry, and [masking](/wiki/cs/speculative-execution/transient-execution/mitigations#make-the-wrong-path-harmless) of pointers that user programs pass in.

On an Intel processor affected by Microarchitectural Data Sampling with simultaneous multithreading (SMT) on, the `mds` line reads `Mitigation: Clear CPU buffers; SMT vulnerable` instead: the `verw` instruction [clears the buffers](/wiki/cs/speculative-execution/transient-execution/mitigations#clear-or-stop-sharing-buffers) on each return to user space, but a sibling hardware thread, another instruction stream the core runs at once, could still sample them. The `spectre_v2` line names the [indirect-branch defence](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered), then the states of the Indirect Branch Predictor Barrier (IBPB), Single Thread Indirect Branch Predictors (STIBP), filling of the return stack buffer (RSB), and the Branch History Injection (BHI) defences.

## Windows

Microsoft's SpeculationControl PowerShell module reports, for each issue, whether the hardware supports the mitigation and whether Windows has it enabled. Windows clients block module scripts by default; the second line allows them until the PowerShell session closes:

```powershell
Install-Module SpeculationControl
Set-ExecutionPolicy RemoteSigned -Scope Process
Import-Module SpeculationControl
Get-SpeculationControlSettings
```

In its report, `kernel VA shadow` is Windows' [page-table isolation](/wiki/cs/speculative-execution/transient-execution/mitigations#take-the-secret-out-of-reach), its defence against Meltdown.

## Turning mitigations off

Booting Linux with `mitigations=off` disables "all optional CPU mitigations": on x86 it equals `nopti`, `nospectre_v1`, `nospectre_v2`, `spec_store_bypass_disable=off`, `mds=off`, `l1tf=off` and every other per-vulnerability switch. Page table entry (PTE) inversion, the kernel's defence against L1 Terminal Fault, stays, since it "cannot be controlled", and defences compiled into programs or built into browsers are untouched.

The kernel's Spectre document says its mitigations "can be disabled" if "all userspace applications are from trusted sources and do not execute externally supplied untrusted code", and its attack-vector document says the same of the defences around virtual machines where no untrusted ones run. A dedicated build or compute node running only its owner's code qualifies; a shared host, a hypervisor for other people's virtual machines and a desktop, whose browser runs code from every page it opens, do not. Working exploit code has also turned up outside published research: a Spectre variant 1 exploit for Linux, uploaded to the malware-scanning site VirusTotal in February 2021, read `/etc/shadow` on Julien Voisin's vulnerable Fedora machine in a couple of minutes.

Since Linux 6.17, x86 kernels can instead drop defences per attack vector. `mitigations=auto,no_user_kernel` drops those that protect the kernel from local programs, which the attack-vector document suggests where no untrusted programs run, "such as with single-user systems", noting that the vulnerabilities Linux mitigates "have generally not been shown to be exploitable from browser-based sandboxes". Because the kernel maps all physical memory, it warns, the option also leaves one process not fully protected from another.

## Sources

- Linux kernel documentation: the [sysfs CPU interface](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/Documentation/ABI/testing/sysfs-devices-system-cpu), [Spectre Side Channels](https://docs.kernel.org/admin-guide/hw-vuln/spectre.html), [Microarchitectural Data Sampling](https://docs.kernel.org/admin-guide/hw-vuln/mds.html), [L1 Terminal Fault](https://docs.kernel.org/admin-guide/hw-vuln/l1tf.html), [Attack Vector Controls](https://docs.kernel.org/admin-guide/hw-vuln/attack_vector_controls.html) and the [kernel's command-line parameters](https://docs.kernel.org/admin-guide/kernel-parameters.html)
- Linux kernel source, [arch/x86/kernel/cpu/bugs.c](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/arch/x86/kernel/cpu/bugs.c)
- Microsoft, [KB4074629: Understanding SpeculationControl PowerShell script output](https://support.microsoft.com/en-us/servicing/os/windows-11/2020/09/kb4074629-understanding-speculationcontrol-powershell-script-output), and [about_Execution_Policies](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_execution_policies?view=powershell-5.1), Microsoft Learn
- Voisin, [Spectre exploits in the "wild"](https://dustri.org/b/spectre-exploits-in-the-wild.html) (1 March 2021)
