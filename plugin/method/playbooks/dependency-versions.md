# Dependency versions — resolve, pick, verify (portable playbook)

> Read before choosing a dependency or runtime version, or bumping one. Backs the supply-chain bullet in
> `CLAUDE.core.md` §Security posture; the installed-version rule is in §Verification discipline.

- **Resolve from the registry metadata**, not a search API. A version the metadata marks as the latest release
  can be a pre-release.
- **Runtimes: prefer LTS** and match `@types/node` to it.
- **Prefer versions a platform manages for the whole set** over pinning each one.
- **Defer a breaking latest major** and say why.
- **A peer-dependency range is not proof of runtime support.** Run a smoke test before a version bump.
