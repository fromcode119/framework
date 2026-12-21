// Image build definition for CI.
//
// Every target below forks from the SAME `builder` stage in the Dockerfile. Building them in one
// `bake` invocation means BuildKit resolves base + builder ONCE and branches — four separate
// `docker build` calls would repeat the expensive npm install and compile four times over.
//
// Local use is identical to CI, which is the point:
//   docker buildx bake                 # build all targets locally
//   docker buildx bake api             # just one
//   VERSION=v2.0.1 docker buildx bake --push

variable "REGISTRY" { default = "ghcr.io/fromcode119" }

// Set by CI from the git tag. Locally it stays "dev" so a stray local build can never be mistaken
// for a release, and can never overwrite one in the registry.
variable "VERSION" { default = "dev" }

// The repository these images are built FROM, stamped into every image as the OCI source label.
//
// This is not decoration. GHCR decides which repository a container package belongs to from this
// label, and that ownership is what lets a workflow push to it. Without the label, a package keeps
// whatever link it was first created with and follows that repository through renames — which is
// exactly what bit us: the original repo was renamed to an archive, all four packages silently
// followed it, and the new `framework` repo could no longer push to its own images
// (`denied: permission_denied: write_package`) despite holding `packages: write`.
//
// With the label, a push re-points the package at this repository, so the linkage is declared here
// rather than inherited from history.
variable "SOURCE" { default = "https://github.com/fromcode119/framework" }

// One platform per build. CI runs one job per platform, each on a runner of that architecture (no
// emulation), and pushes `<version>-<arch>`; a last job joins them under `<version>` and `latest`.
// A local build stays on this machine's own platform when PLATFORM is left empty.
variable "PLATFORM" { default = "" }

// `-amd64` / `-arm64` in CI, so the per-platform images never take the shared tag the merge job
// writes. Empty locally, where the build is tagged `<version>` and `latest` as before.
variable "TAG_SUFFIX" { default = "" }

function "image_tags" {
  params = [name]
  result = TAG_SUFFIX == "" ? ["${REGISTRY}/${name}:${VERSION}", "${REGISTRY}/${name}:latest"] : ["${REGISTRY}/${name}:${VERSION}${TAG_SUFFIX}"]
}

group "default" {
  targets = ["api", "admin", "frontend", "gateway"]
}

// Shared by every target. Built for linux/amd64 AND linux/arm64: the images are the documented way
// to install the framework, and an amd64-only image refuses to pull on an Apple-silicon Mac or an
// ARM server ("no matching manifest for linux/arm64/v8"). The cache is kept per platform, so the
// two builds never evict each other's layers.
target "_common" {
  context    = "."
  dockerfile = "Dockerfile"
  platforms  = PLATFORM == "" ? [] : [PLATFORM]
  cache-from = ["type=gha,scope=images${TAG_SUFFIX}"]
  cache-to   = ["type=gha,mode=max,scope=images${TAG_SUFFIX}"]
  labels     = {
    "org.opencontainers.image.source"  = SOURCE
    "org.opencontainers.image.version" = VERSION
  }
}

target "api" {
  inherits = ["_common"]
  target   = "api-only"
  tags     = image_tags("framework-api")
}

target "admin" {
  inherits = ["_common"]
  target   = "admin-only"
  tags     = image_tags("framework-admin")
}

target "frontend" {
  inherits = ["_common"]
  target   = "frontend-only"
  tags     = image_tags("framework-frontend")
}

// Only needed for single-domain deployments, where the gateway is the ingress. A host that puts
// Traefik (or any other proxy) in front does not run this.
target "gateway" {
  inherits = ["_common"]
  target   = "gateway-only"
  tags     = image_tags("framework-gateway")
}
