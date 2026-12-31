export namespace coepCredentialless {
    let value: "credentialless";
    let reason: string;
}
export function coepStaged(why: string): {
    value: "credentialless";
    reportOnly: boolean;
    reason: string;
};
export function coepEmbeds(why: string): {
    value: "credentialless";
    reportOnly: boolean;
    reason: string;
};
export function turnstileOptIns(where: string): {
    coep: {
        value: "credentialless";
        reportOnly: boolean;
        reason: string;
    };
    integrityPolicy: {
        value: "report-only";
        reason: string;
    };
};
export function embeds(where: string): {
    value: boolean;
    reason: string;
};
export namespace doorCoep {
    let value_1: "credentialless";
    export { value_1 as value };
    let reason_1: string;
    export { reason_1 as reason };
}
export namespace integrityStaged {
    let value_2: "report-only";
    export { value_2 as value };
    let reason_2: string;
    export { reason_2 as reason };
}
export namespace integrityEnforced {
    let value_3: "enforce";
    export { value_3 as value };
    let reason_3: string;
    export { reason_3 as reason };
}
export namespace integrityTurnstile {
    let value_4: "report-only";
    export { value_4 as value };
    let reason_4: string;
    export { reason_4 as reason };
}
export namespace integrityStagedStatic {
    let value_5: "report-only";
    export { value_5 as value };
    let reason_5: string;
    export { reason_5 as reason };
}
export namespace integrityNoScript {
    let value_6: "enforce";
    export { value_6 as value };
    let reason_6: string;
    export { reason_6 as reason };
}
export namespace typesEnforced {
    let value_7: true;
    export { value_7 as value };
    let reason_7: string;
    export { reason_7 as reason };
}
export namespace typesEnforcedStatic {
    let value_8: true;
    export { value_8 as value };
    let reason_8: string;
    export { reason_8 as reason };
}
export namespace typesNoScript {
    let value_9: true;
    export { value_9 as value };
    let reason_9: string;
    export { reason_9 as reason };
}
export namespace unlistedStaged {
    let value_10: "report-only";
    export { value_10 as value };
    let reason_10: string;
    export { reason_10 as reason };
}
export namespace nothingUnlisted {
    let value_11: boolean;
    export { value_11 as value };
    let reason_11: string;
    export { reason_11 as reason };
}
export namespace beaconNotStrict {
    let reason_12: string;
    export { reason_12 as reason };
}
export namespace bswNotStrict {
    let reason_13: string;
    export { reason_13 as reason };
}
export namespace stripeForms {
    let value_12: string[];
    export { value_12 as value };
    let reason_14: string;
    export { reason_14 as reason };
}
export namespace paypalForms {
    let value_13: string[];
    export { value_13 as value };
    let reason_15: string;
    export { reason_15 as reason };
}
export const IMMUTABLE: {
    "Cache-Control": string;
};
export function hashed(...patterns: string[]): {
    [k: string]: {
        "Cache-Control": string;
    };
};
