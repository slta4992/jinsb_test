//
//  TweakGuard.swift
//  jinsb
//
//  One place that answers "can this tweak run here?". A tweak that is not injected, or that has no
//  entitlement in the app it is asked about, is "Unavailable" - never a half hook, never a crash and
//  never a respring. The scripts in the catalog apply the same rule in JavaScript.
//

import Foundation

struct TweakGuard {
    static func availabilityStatus(for tweakId: String, dylibPresent: Bool, hasEntitlement: Bool) -> String {
        guard dylibPresent && hasEntitlement else { return "Unavailable" }
        return tweakId.isEmpty ? "Unavailable" : "Ready"
    }
}
