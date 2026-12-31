#import <mach/mach.h>
#import <mach/mach_host.h>

// The bulk read primitives relay host_statistics64 copyouts, so the
// vm_statistics64 layout is part of the exploit contract, not an implementation
// detail: every buffer, count and relay window is sized from
// HOST_VM_INFO64_COUNT. A silent ABI change must fail the build instead of
// quietly resizing those windows.
//
// Layouts verified against the copyout relay:
//   iOS 26.5 SDK (Xcode 26.6)  ->  62 words, 0xf8 bytes
//   iOS 27.x SDK (Xcode 27.3)  -> 104 words, 0x1a0 bytes
//
// Anything else is unverified: re-check the relay before adding it here.
_Static_assert((HOST_VM_INFO64_COUNT == 62 &&
                sizeof(vm_statistics64_data_t) == 0xf8) ||
               (HOST_VM_INFO64_COUNT == 104 &&
                sizeof(vm_statistics64_data_t) == 0x1a0),
               "vm_statistics64 ABI is not a verified layout "
               "(iOS 26.5: 62 words/0xf8, iOS 27.x: 104 words/0x1a0). "
               "Re-verify the host_statistics64 copyout relay before building "
               "against this SDK.");
