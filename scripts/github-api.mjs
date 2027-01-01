// Read-only access to GitHub's GraphQL API through the logged-in GitHub CLI.
import { execFileSync } from "node:child_process";

// GitHub's own "there is no such thing" is an answer, unlike a timeout or a rate limit.
const saysMissing = (reply) => {
  try {
    const { data, errors } = JSON.parse(reply);
    return data && errors?.length && errors.every(({ type }) => type === "NOT_FOUND") ? data : null;
  } catch {
    return null;
  }
};

/** With `missing`, something that does not exist comes back as null instead of failing. */
export function graphql(query, variables, { missing = false } = {}) {
  const fields = Object.entries(variables).flatMap(([name, value]) => (value === null ? [] : ["-f", `${name}=${value}`]));
  // The proxy on home-serve sometimes drops a TLS handshake, so a failed request gets two more tries.
  for (let attempt = 1; ; attempt += 1) {
    try {
      const reply = execFileSync("gh", ["api", "graphql", "-f", `query=${query}`, ...fields], { encoding: "utf8", timeout: 30_000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
      const { data, errors } = JSON.parse(reply);
      if (!data || errors?.length) throw new Error("GitHub returned a partial result");
      return data;
    } catch (error) {
      const answer = missing ? saysMissing(error.stdout) : null;
      if (answer) return answer;
      if (error.code === "ENOENT") throw new Error("snapshot: the GitHub CLI (gh) is not installed or not on PATH");
      if (attempt === 3) throw new Error(`snapshot: GitHub request failed: ${error.stderr?.trim() || error.message}`);
    }
  }
}

const repositoryQuery = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { databaseId } }`;

/** The id of the repository a name leads to, also when it is a former name. Null when it leads nowhere. */
export function repositoryId(nameWithOwner) {
  const [owner, name] = nameWithOwner.split("/");
  return graphql(repositoryQuery, { owner, name }, { missing: true }).repository?.databaseId ?? null;
}
