import Foundation

struct TweakGuard {
    static func availabilityStatus(for tweakId: String, dylibPresent: Bool, hasEntitlement: Bool) -> String {
        guard dylibPresent && hasEntitlement else { return "Unavailable" }
        return tweakId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Unavailable" : "Ready"
    }

    static func markerAvailable(_ markerName: String) -> Bool {
        guard !markerName.isEmpty else { return false }
        return NSClassFromString(markerName) != nil
    }

    static func evaluate(tweakId: String, markerName: String, hasEntitlement: Bool) -> String {
        let present = markerAvailable(markerName)
        return availabilityStatus(for: tweakId, dylibPresent: present, hasEntitlement: hasEntitlement)
    }
}
