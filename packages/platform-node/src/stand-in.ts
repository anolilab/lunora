/** An object that defines the members read on every call and can build the platform's own object for the rest. */
interface StandIn {
    platformObject: () => object;
}

/** Answer every member `standIn` does not define from its platform object, so a rarely read one is slower but never missing. */
const delegateOtherMembers = (standIn: { prototype: StandIn }): void => {
    Object.setPrototypeOf(
        standIn.prototype,
        new Proxy(
            {},
            {
                get: (_target, member, receiver: StandIn): unknown => {
                    const platformObject = receiver.platformObject();
                    const value: unknown = Reflect.get(platformObject, member, platformObject);

                    return typeof value === "function" ? (value.bind(platformObject) as unknown) : value;
                },
            },
        ),
    );
};

export type { StandIn };
export { delegateOtherMembers };
