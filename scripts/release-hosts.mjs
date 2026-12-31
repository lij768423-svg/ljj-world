// The static hosts that serve ljj.world, as ssh targets. While the public entry moves from Tokyo to Hong Kong both get
// every release, so DNS can point at either one. `hk-entry` is an alias in ~/.ssh/config on home-serve (root there);
// root@100.98.6.14 is japan-gateway over Tailscale. RELEASE_HOST replaces the list: one target, or several with commas.
export const releaseHosts = (process.env.RELEASE_HOST ?? "hk-entry,root@100.98.6.14").split(",").map((host) => host.trim()).filter(Boolean);
if (!releaseHosts.length || new Set(releaseHosts).size !== releaseHosts.length) throw new Error("RELEASE_HOST needs one or more different ssh targets");
for (const host of releaseHosts) if (!/^[\w.@][\w.@-]*$/.test(host)) throw new Error(`Unsafe RELEASE_HOST ${host}`);
