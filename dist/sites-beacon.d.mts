export function beacon(where: string): {
    value: boolean;
    reason: string;
};
export function beaconManual(where: string): {
    value: "manual";
    reason: string;
};
export function beaconPinned(where: string): {
    value: "manual";
    reason: string;
};
export namespace pinnedNotStrict {
    let reason: string;
}
