// The static hosts that serve ljj.world, as ssh targets. `hk-entry` is an alias in ~/.ssh/config on home-serve (root
// there). Tokyo (japan-gateway) left the list on 2027-01-01 and stops on 2027-01-12. RELEASE_HOST replaces the list: one
// target, or several with commas.
export const releaseHosts = (process.env.RELEASE_HOST ?? "hk-entry").split(",").map((host) => host.trim()).filter(Boolean);
if (!releaseHosts.length || new Set(releaseHosts).size !== releaseHosts.length) throw new Error("RELEASE_HOST needs one or more different ssh targets");
for (const host of releaseHosts) if (!/^[\w.@][\w.@-]*$/.test(host)) throw new Error(`Unsafe RELEASE_HOST ${host}`);
