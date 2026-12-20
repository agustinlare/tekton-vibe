# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- The Docker builder stage runs on the build host's platform, so multi-arch images compile the
  frontend once natively instead of again under arm64 emulation.

## [0.1.1] - 2026-12-20

### Changed
- The release workflow now always pushes the Helm chart to `oci://ghcr.io/agustinlare/charts/tekton-vibe`
  (previously opt-in through `PUBLISH_HELM_OCI`), and still attaches the `.tgz` to the GitHub release.
- A tag is refused unless it matches `Chart.yaml` (`version` and `appVersion`), `package.json` and a
  `CHANGELOG.md` section. The chart is packaged as committed, and the image is tagged `X.Y.Z`
  without the `v` prefix.
- CI runs typecheck, lint and unit tests before publishing. Images ship with SBOM and provenance.
- Project name unified as `tekton-vibe`.

## [0.1.0] - 2026-12-20

### Added
- Initial release: PipelineRuns dashboard, pipeline DAG, step logs, cancel and re-run, mock and
  Kube REST data sources, and a Helm chart for Kubernetes and OpenShift. No image or chart was
  published for this tag.
