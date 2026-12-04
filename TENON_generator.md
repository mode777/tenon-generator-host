# TENON_generator

> **Status:** Draft, standalone. Version 1 is feature-complete but not registered
> with Khronos and not a ratified glTF extension.
>
> **Canonical location:**
> <https://github.com/mode777/tenon-generator-host/blob/main/TENON_generator.md>
>
> **Related host specification:** [TENON Generator Host](SPEC.md)
>
> **Extension name:** `TENON_generator` (provisional)
>
> **Prefix:** `TENON` (not yet a registered vendor prefix)
>
> **Payload version:** 1
>
> **Written against:** glTF 2.0

## Contributors

- The TENON Generator Host project — <https://github.com/mode777/tenon-generator-host>
- The Exo Polyfork project — <https://github.com/mode777/exo-polyfork>

Individual Khronos contacts are added before a registry submission.

## Dependencies

Written against glTF 2.0.

The `javascript-esm` format defined here uses ECMAScript modules, the HTML
Import Maps standard for bare-specifier resolution, and three.js `0.180.0` as
the version 1 runtime. Integrity checks use SHA-256.

## Overview

A GLB normally bakes a mesh. Once baked, the generator and the values that
produced it are lost. This extension keeps them with the baked output, so an
authoring tool that understands the extension can rebuild the same asset at new
parameter values.

The extension is not a rendering or behaviour extension. It does not change how
the baked mesh is displayed, and it is not a replacement for
`KHR_interactivity`. A viewer that ignores it renders the baked mesh normally.
Despite the name, it is unrelated to the glTF `asset.generator` string, which
identifies the tool that wrote the file.

A node carrying `TENON_generator` represents one generated asset instance. The
extension carries:

- a generator source or a verified reference to it;
- the parameter schema, current values and named presets;
- the runtime and import-resolution information needed to execute the source;
- optional provenance, licence and domain metadata.

Because the payload can contain executable source, it is subject to the security
rules in [Security](#security). The extension is always optional: the baked mesh
is the fallback.

## Conformance

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY in this document are to
be interpreted as described in RFC 2119.

## Extension placement

The extension object is placed on the node that represents the generated asset:

```json
{
  "nodes": [
    {
      "name": "stable-57d8b1",
      "extensions": {
        "TENON_generator": {
          "version": 1
        }
      },
      "children": [1]
    },
    {
      "name": "han-stable",
      "mesh": 0
    }
  ]
}
```

The example is abbreviated; `TENON_generator` requires the full payload described
below.

Rules:

- The node is the stable instance root. Its child subtree is the baked output.
- The node's transform is the instance transform. Its name, extras and other
  extensions belong to the instance and MUST be preserved on rebuild.
- Multiple nodes MAY carry `TENON_generator`, each with its own generator and
  values.
- `TENON_generator` MUST be listed in the top-level `extensionsUsed` array.
- `TENON_generator` MUST NOT be listed in `extensionsRequired`. A conforming
  glTF consumer that does not understand it MUST still be able to render the
  baked mesh.
- A writer MUST ensure that the baked child subtree is the output of the
  generator at the exported parameter values. The extension describes the
  recipe for the baked result, not a different asset.

## Payload

The extension value is a JSON object:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `version` | integer | Yes | Envelope version. The current version is `1`. |
| `generator` | object | Yes | Generator, source, runtime and ABI description. |
| `parameters` | object | Yes | Parameter schema, current values and presets. |
| `provenance` | object | No | Source identity and attribution. |
| `metadata` | object | No | Free-form, namespaced metadata. |

### Generator

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `format` | string | Yes | Generator format. Version 1 defines `javascript-esm`. |
| `formatVersion` | integer | Yes | Version of the format and ABI definition. Current version is `1`. |
| `entry` | string | Yes | Name of the exported function to call. Use `default` for the default export. |
| `abi` | object | Yes | Input/output contract. |
| `runtime` | object | Yes for `javascript-esm` | `{ "name": "three", "version": "0.180.0" }`. |
| `url` | string | One of `url` or `source` | HTTPS location of the generator source. |
| `source` | string | One of `url` or `source` | UTF-8 generator source. Takes precedence over `url`. |
| `sha256` | string | Yes | Lowercase hex SHA-256 of the source used for this export. |
| `imports` | object | No (required by the reference host for `javascript-esm`) | Import Maps `imports` fragment for bare specifiers. |
| `license` | object | No | Licence name, URL, notice or SPDX identifier. |
| `metadata` | object | No | Free-form generator metadata. |

Rules:

- At least one of `url` and `source` MUST be present.
- When both are present, `source` is authoritative. It MUST be byte-identical to
  the resource at `url`, and `sha256` MUST match both.
- When only `url` is present, a consumer fetches it and verifies `sha256` before
  using the source.
- `url` and every value in `imports` MUST be an absolute `https://` URL.
- `sha256` MUST be exactly 64 lowercase hexadecimal characters.
- `format` values not defined by this specification MUST NOT be executed. A
  consumer MAY still read the parameter data.
- For `javascript-esm`, `runtime.name` MUST be `three`. `runtime.version` is the
  required three.js version. A consumer MAY accept a compatible version, but
  MUST NOT silently execute against an incompatible major/minor runtime.

### ABI

The ABI describes how to call the generator and what it returns.

| Property | Version 1 value | Description |
| --- | --- | --- |
| `abi.input.kind` | `parameter-object` | Call `entry` with one plain object of parameter values. |
| `abi.output.kind` | `object3d` | The return value is a three.js `Object3D` tree. |

The ABI is versioned by `generator.formatVersion`. A consumer that does not
understand the `format` or either `kind` MUST NOT rebuild the node. It MAY still
display and edit the parameters, but the baked mesh remains authoritative.

Future formats may define other input and output kinds. New kinds do not change
the envelope.

### Parameters

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `schema` | array | Yes | Ordered parameter descriptors. Array order is display order. May be empty. |
| `values` | object | Yes | Current values passed to the generator. May be empty. |
| `presets` | object | No | Named partial value maps. |

The input object is built in this order:

1. Start with each descriptor's `default`, where present.
2. Merge `parameters.values`.
3. If the user selects a preset, merge that preset's values.
4. Validate the result against the descriptors.
5. Call `entry(input)`.

`values` is authoritative for the baked output. `default` is the reset value and
the fallback for a missing key; a consumer MUST NOT replace a present value with
its default on load.

`values` MUST contain only keys defined in `schema`. A missing key falls back to
the descriptor's `default`. A writer SHOULD include every key, including values
equal to the default, so the exported state is explicit.

Values in version 1 are JSON scalars only: string, number or boolean. Nested
objects, arrays and `null` are not permitted. A generator that needs richer
input requires a future format version.

Applying a preset is a UI convenience. The extension does not define
generator-specific preset precedence. The writer is responsible for exporting
`values` that reproduce the baked output. A preset value map is partial: keys it
does not mention keep their current values.

If a select value names a preset (for example a `colorway` value matching a
`parameters.presets` key), a consumer SHOULD apply that preset's values to the
dependent controls before calling the generator. Sending both the selector and
stale explicit values can override the preset and make the selector appear to
have no effect.

### Parameter descriptors

Each entry in `parameters.schema` is an object:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `key` | string | Yes | Unique key passed to the generator. |
| `type` | string | Yes | `number`, `integer`, `boolean` or `string`. |
| `default` | scalar | No | Initial and reset value. |
| `title` | string | No | Short UI label. |
| `description` | string | No | Plain-language explanation. |
| `enum` | array | No | Allowed values. Implies a choice control. |
| `minimum` | number | No | Inclusive lower bound for numeric types. |
| `maximum` | number | No | Inclusive upper bound for numeric types. |
| `multipleOf` | number | No | Positive step/quantisation hint for numeric types. |
| `format` | string | No | Value format hint. Version 1 defines `color`. |
| `control` | string | No | UI hint: `range`, `select`, `color`, `toggle` or `text`. |
| `unit` | string | No | Display unit, such as `m`, `deg` or `s`. |
| `metadata` | object | No | Free-form parameter metadata. |

Rules:

- `key` MUST match `^[A-Za-z_][A-Za-z0-9_.-]*$` and MUST be unique within the
  schema.
- `type: "number"` accepts a finite JSON number. `type: "integer"` accepts a JSON
  number with no fractional part. `type: "boolean"` accepts `true` or `false`.
  `type: "string"` accepts a JSON string.
- `default`, every `enum` entry and every value MUST satisfy the descriptor's
  type and constraints.
- `enum` MUST contain at least one unique value of the descriptor's type.
- `minimum`, `maximum` and `multipleOf` MUST only be used with numeric types.
  `minimum` and `maximum` are inclusive. `multipleOf` MUST be greater than zero.
  Tools SHOULD tolerate floating-point representation when checking steps such as
  `0.05`.
- `format: "color"` MUST be a string of the form `#rrggbb` in sRGB. The value is
  case-insensitive; writers SHOULD emit lowercase.
- `control` is a hint only. A consumer MAY choose a different control. Unknown
  controls MUST be ignored rather than rejected.
- `metadata` is free-form. Tools MUST ignore keys they do not understand.
- Unknown descriptor properties MUST be ignored for forward compatibility.
- A value that fails validation MUST NOT be passed to the generator. The
  consumer keeps the baked mesh and reports the problem.

Examples:

```json
{
  "key": "roofPitch",
  "type": "number",
  "minimum": 20,
  "maximum": 36,
  "multipleOf": 1,
  "control": "range",
  "default": 27,
  "title": "Roof pitch",
  "description": "Slope of the tile roof in degrees."
}
```

```json
{
  "key": "faction",
  "type": "string",
  "enum": ["none", "wei", "shu", "wu"],
  "control": "select",
  "default": "none",
  "title": "Faction"
}
```

```json
{
  "key": "platform",
  "type": "string",
  "format": "color",
  "control": "color",
  "default": "#c8b89e",
  "title": "Platform earth"
}
```

### Provenance

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `assetId` | string | No | Source asset identifier. |
| `title` | string | No | Human-readable asset title. |
| `url` | string | No | HTTPS page for the source asset. |
| `metadata` | object | No | Free-form provenance metadata. |

Provenance is informative. It MUST NOT change rebuild behaviour.

### Metadata

`metadata` objects are free-form JSON objects. Tools MUST ignore keys they do not
understand. Namespaced keys are recommended, for example:

```json
{
  "metadata": {
    "polyfork": {
      "affects": "geometry"
    }
  }
}
```

Metadata is not a substitute for a normative field. If a value changes how a tool
must rebuild or validate, it belongs in the core payload.

## Generator format: `javascript-esm` version 1

### Loading

The source is a single ECMAScript module.

- `entry` names an exported function. `"default"` names the default export.
- The module MUST NOT depend on relative imports, `import.meta.url`, or dynamic
  imports of specifiers not declared in `generator.imports`.
- Module evaluation MUST NOT perform network, filesystem, DOM or host-global side
  effects. It may define values and functions.
- The source is untrusted. See [Security](#security) before executing it.

### Input

The input is one plain object built from the parameter schema and values as
described in [Parameters](#parameters). It contains only JSON scalars.

- The entry MUST NOT rely on mutating the input object.
- The entry MUST NOT receive `THREE.Color` instances, callbacks or host objects.
  A generator that wants a colour receives the `#rrggbb` string.

### Output

For `abi.output.kind: "object3d"` and `runtime.name: "three"`:

- The entry returns a three.js `Object3D` tree, or a `Promise` resolving to one.
  A consumer MUST await a promise.
- The result MUST satisfy `result.isObject3D === true`.
- The result MUST NOT be a `THREE.Scene`. It is added as a child of the
  extension node.
- The result's own transform and name are preserved as the child's transform and
  name.

### Rebuild

A rebuild replaces the extension node's **children**, not the node:

1. Validate the new values.
2. Call the generator and await the output.
3. Verify the output against the ABI.
4. Remove the node's current children and add the new output as the only child.
5. Preserve the node's transform, name, extras and other extensions.
6. Release resources owned by the removed subtree according to the runtime
   (for three.js, dispose geometries, materials and textures).

The old children MUST remain in place until the new output has been produced and
validated. A failed rebuild MUST leave the baked or previously rebuilt subtree
intact.

### Determinism and side effects

For the same input values and the same runtime version, the entry MUST produce
the same output. It MUST NOT:

- read the current time or use unseeded randomness;
- access the network, filesystem, DOM, `window`, `document` or host globals;
- mutate state outside the returned object tree;
- require a WebGL renderer. Construction is CPU-side; rendering is the host's
  responsibility.

Polyfork's `createAsset(params)` satisfies this contract for version 1.

## Import resolution

`generator.imports` is a fragment of the HTML Import Maps `imports` object. It
exists because a generator such as Polyfork's module imports bare specifiers:

```js
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
```

Bare specifiers are not URLs. The extension carries the resolution separately:

```json
{
  "runtime": { "name": "three", "version": "0.180.0" },
  "imports": {
    "three": "https://unpkg.com/three@0.180.0/build/three.module.js",
    "three/addons/": "https://unpkg.com/three@0.180.0/examples/jsm/"
  }
}
```

The source itself is never rewritten. Keeping it byte-identical preserves the
SHA-256 and the source's own licence notices.

A consumer MUST resolve every bare specifier used by the source through
`generator.imports` or an equivalent local runtime. A consumer MUST NOT fetch a
module that the source imports but `imports` does not declare.

Consumers have two valid strategies:

1. **Supply a local runtime.** A consumer that already ships three.js `0.180.0`
   resolves `three` and `three/addons/` to its own modules. No network fetch is
   needed, and the consumer controls the runtime's integrity.
2. **Apply the import map.** A browser consumer without a bundler can install
   `generator.imports` as an import map in a fresh document, iframe or worker,
   then import the source from a Blob URL. Import maps are scoped to a realm and
   must be installed before the first module resolution in that realm.

The reference host in `tenon-generator-host` uses strategy 2 exclusively:
`imports` is required for `javascript-esm`, must be non-empty, and every value
must be an absolute HTTPS URL without credentials. No specific keys are
required: define every bare specifier the generator imports, including `three`
and any addons it uses. The host does not ship a local runtime, does not merge
defaults and has no fallback. It validates and bounds the map, then installs it in the fresh
opaque execution realm before importing the source. If a CDN module fails to
load, the host returns an `import` error naming the failed specifier or URL.

A bundler can alias the specifiers to its own copy of the declared runtime. A
Node.js consumer needs a loader, bundler or specifier rewrite; Node does not
apply browser import maps natively.

Other rules:

- The SHA-256 authenticates the **generator source only**. It does not
  authenticate the runtime or the import URLs. A consumer using strategy 2
  treats the CDN modules as untrusted executable code; it MUST NOT claim that
  the source hash covers them.
- If any specifier cannot be resolved, or the runtime version is incompatible,
  the consumer MUST NOT execute the generator. The baked mesh remains.
- Multiple generators with conflicting runtime versions require isolation
  (separate realms or resolvers).
- Version 1 does not support relative imports or `import.meta.url`. A generator
  requiring either needs a future format version or a host-provided base URL.
- A non-JavaScript consumer can still read `parameters` and `provenance`. It
  cannot rebuild, and the baked mesh remains authoritative.

## Security

`TENON_generator` can carry executable source. Implementers MUST treat it as
untrusted input.

- A consumer MUST NOT execute the generator merely because a GLB was opened,
  parsed or rendered. Execution requires an explicit user action.
- A consumer MUST choose the trusted or isolated profile below. A source the
  consumer cannot authenticate, including inline source from an untrusted GLB,
  MUST use the isolated profile. The trusted profile is not a security boundary.
- In the isolated profile, the generator MUST be denied access to the network,
  filesystem, DOM and host globals, with time and memory limits. Runtime modules
  may be supplied by the host or fetched with explicit user consent before
  execution; the generator itself MUST NOT initiate network requests.
- The consumer MUST verify `sha256` against the exact source before executing it.
- The consumer MUST validate all parameter values before calling the generator.
- The consumer MUST keep the baked subtree if verification, resolution,
  validation or execution fails, and MUST report the failure.
- The consumer SHOULD show the licence, provenance and source origin before or
  during execution.
- The import map is a resolution hint, not a trust anchor. A consumer SHOULD NOT
  fetch runtime modules from URLs in an untrusted GLB without confirmation.
- The extension MUST NOT be listed in `extensionsRequired`; the baked mesh is the
  fallback for consumers that do not support the extension.

This extension does not make arbitrary scripts safe. It defines a contract for
tools that have an explicit, sandboxed rebuild workflow.

### Execution profiles

The extension does not carry a "safe to run" flag, and a consumer MUST NOT trust
one if it did. The consumer chooses a profile from its own policy and the
source's provenance.

#### Trusted profile

- The generator runs in the host realm after explicit user consent.
- It is only for a source the host already trusts: a known origin with a verified
  hash, a hash the host has pinned and approved, or source the user authored.
- It gives a live three.js `Object3D` and full fidelity.
- It is **not** a security boundary. A bug or malicious source can read host
  globals, call host APIs and tamper with the scene.

A same-realm `import()`, `eval()` or `new Function()` MUST NOT be described as a
sandbox. If the host cannot provide a real boundary, it must use the trusted
profile with explicit consent or refuse to rebuild.

#### Isolated profile

- The generator runs in a separate realm: a sandboxed iframe, a worker, a child
  process or a VM.
- It is required for inline source from an untrusted GLB and for any source the
  host cannot authenticate.
- It has no access to host DOM, storage, credentials, SDK objects or the live
  scene.
- Its output is serialized and validated before it reaches the host.

### Isolated output and transport

A live three.js `Object3D` cannot cross a real security boundary without either
same-origin access, which defeats the boundary, or serialization. An isolated
executor therefore:

1. Runs the generator in the isolated realm.
2. Serializes the result, normally to GLB with `GLTFExporter`, or to a restricted
   scene-graph JSON.
3. Sends the bytes or data to the host.
4. Validates the result against size, structure and extension limits.
5. Rehydrates it with a loader and replaces the node's children.

The semantic ABI remains `object3d`; serialization is a transport detail. If the
output uses features the serializer cannot represent, such as custom shaders,
callbacks or live animation controllers, isolated execution cannot reproduce it
faithfully. The consumer MUST report that and keep the baked mesh, or use the
trusted profile.

### Isolated output validation

Before rehydrating isolated output, the host SHOULD:

- enforce a maximum byte size;
- enforce node, mesh, primitive, triangle, material, texture and animation
  limits;
- reject external URIs and allow only embedded data or host-provided assets;
- allow only a whitelist of glTF extensions, material models and texture formats;
- ignore or reject unknown `extras`, and never execute functions found in them;
- strip or whitelist extension objects emitted by the generator's own
  `userData`/`extras`;
- decode textures with dimension and pixel limits;
- parse in a worker or separate process if the parser itself is a concern;
- keep the baked subtree and report the failure if validation fails.

### Resource limits

- The host, not the sandbox, owns the timeout. Terminate the realm if it does not
  return within a fixed budget.
- Run one rebuild at a time; cancel or ignore stale results.
- Cap the input schema, source size and output size.
- Treat browser memory limits as best-effort. Use a process or VM when hard
  limits are required.
- Do not leave a live message channel behind after a timeout, error or dispose.

### Browser mechanism

A practical isolated profile is a dedicated sandboxed iframe, preferably served
from a separate origin:

- `sandbox="allow-scripts"` without `allow-same-origin`, `allow-popups`,
  `allow-top-navigation`, `allow-forms`, `allow-modals` or `allow-downloads`.
- A narrow CSP: HTTPS module scripts for the import-map origins, `blob:` for
  the runner and generator, `connect-src https: blob:` only if generator fetch is
  allowed, no images/forms/frames/workers, no `eval` and no WebAssembly.
- Deny device and clipboard permissions with Permissions Policy.
- Import-map URL policy enforced by the host: absolute HTTPS only, no
  credentials, non-empty bounded entries and no hard-coded specifier names. A
  consumer that requires a trusted runtime uses strategy 1; the reference host
  uses strategy 2 and treats CDN modules as untrusted code inside the sandbox.
- CDN modules can change over time and can exfiltrate source or values over
  HTTPS. Disclose the CDN origins in consent; the sandbox, storage denial and
  output validation remain the security boundary.
- A dedicated `MessageChannel`. The host MUST ignore unrelated `window` messages
  and validate the result as data, never as protocol traffic.
- Remove the iframe on timeout, error or dispose.

A worker is a lighter option, but it is normally same-origin and may retain
access to same-origin storage and credentials. It is only a strong choice when
the worker itself runs in an opaque origin and its CSP denies network and
storage. A same-origin iframe without a `sandbox` attribute is not a boundary.

### Non-browser mechanism

- A child process with Deno's default-deny permission model (no network or
  write; read access only to the declared runtime modules) plus a memory cap is
  a practical Node/CLI profile. A CDN import map requires network access and
  therefore needs additional isolation and review.
- A container or VM is appropriate when hard isolation is required.
- Do not use Node's `vm` module, `vm2` or an in-process `eval` as a security
  boundary.
- SES or another hardened-JavaScript compartment is an advanced option for hosts
  that need live objects. It is not a substitute for a separate process when the
  source is untrusted, and it does not solve CPU or memory exhaustion.

## Versioning

- `version` is the envelope version. It changes only for breaking changes to the
  top-level payload.
- `formatVersion` is the generator format and ABI version. It changes for
  breaking changes to the `javascript-esm` contract or its ABI kinds.
- Consumers MUST ignore unknown optional properties.
- A consumer MUST NOT rebuild when `format`, `formatVersion`, `abi.input.kind` or
  `abi.output.kind` is unknown.
- The extension name does not carry a version suffix.
- New parameter types or controls require a new envelope version if they cannot
  be ignored safely.

## Polyfork adapter (non-normative)

The first implementation is the Exo Polyfork plugin. This section shows how the
Polyfork formats map onto `TENON_generator`.

| Polyfork `-params.json` | `TENON_generator` |
| --- | --- |
| `params[key].type: "choice"` and `options` | `type: "string"`, `enum: options`, `control: "select"` |
| `params[key].type: "range"` and `min`/`max`/`step` | `type: "number"`, `minimum`, `maximum`, `multipleOf: step`, `control: "range"` |
| `params[key].type: "color"` | `type: "string"`, `format: "color"`, `control: "color"` |
| `params[key].type: "toggle"` | `type: "boolean"`, `control: "toggle"` |
| `label` / `describe` / `default` | `title` / `description` / `default` |
| `affects` | `metadata.affects` |
| `presets` | `parameters.presets` |

Polyfork's preset maps do not include the controlling choice (for example
`faction`). The adapter SHOULD add that key to each preset so selecting a preset
also updates the choice; otherwise a generic tool would change the colours while
leaving the choice stale.

Generator fields:

- `generator.url` is `https://polyfork.dev/cdn/{id}.mjs`.
- `generator.sha256` is the SHA-256 of that module's UTF-8 text.
- `generator.runtime` is `{ "name": "three", "version": "0.180.0" }`.
- `generator.imports` is the import map documented in the module header and
  already used by the
  [Exo Polyfork preview page](https://github.com/mode777/exo-polyfork/blob/main/plugin/preview.html):
  `three` → `https://unpkg.com/three@0.180.0/build/three.module.js` and
  `three/addons/` → `https://unpkg.com/three@0.180.0/examples/jsm/`.
- `generator.license` is `{ "name": "Polyfork", "url": "https://polyfork.dev/licensing" }`.
- `parameters.schema` is built from `https://polyfork.dev/cdn/{id}-params.json`.
- `parameters.values` is the object passed to `createAsset(params)`.
- `provenance` uses the asset id, title and `https://polyfork.dev/asset/{id}`.
- `metadata` may carry Polyfork-specific data such as the `materials` block;
  generic tools ignore it.

Source policy:

- Reference by default: Polyfork exports carry `generator.url` and `sha256`, not
  `generator.source`.
- A consumer that has pinned and approved the Polyfork module hash MAY use the
  trusted profile for the reference path. Inline source from an untrusted GLB
  MUST use the isolated profile or be refused.
- Inline source is an explicit user opt-in. Polyfork's licence restricts
  redistribution of the `.mjs`; the export UI must show that warning and must not
  enable source embedding by default.
- The example hash is for the `stable-57d8b1.mjs` content fetched on
  2026-11-29. It changes if Polyfork rebuilds the asset.

See [TENON_generator.example.json](./TENON_generator.example.json) for a complete
reference payload.

## Publishing and promotion

This document is a standalone draft. Before it can be cited as a glTF extension:

1. Stabilize the schema and add conformance test assets.
2. Request the `TENON` vendor prefix from Khronos by opening a glTF issue with
   the prefix, project name and contact URL.
3. Submit the specification, JSON schema and test assets using the Khronos
   extension template, under `extensions/2.0/Vendor/TENON_generator/`.
4. Add the extension to the glTF Extension Registry.
5. Promote to `EXT_` only when more than one vendor implements it.
6. `KHR_` requires Khronos ratification. Executable source is a poor fit for
   ratification; vendor or multi-vendor status is the realistic target.

The name may need to change when it is registered. Khronos naming guidance
recommends `<PREFIX>_<scope>_<feature>`; `TENON_node_generator` is a likely
registered form. The extension name is therefore provisional until registration.

## Known implementations

- [Exo Polyfork](https://github.com/mode777/exo-polyfork) exports reference
  payloads by default and supports explicit inline source. Implementation:
  [plugin/src/tenon.ts](https://github.com/mode777/exo-polyfork/blob/main/plugin/src/tenon.ts).

## Example

- [Example payload](./TENON_generator.example.json)
- [JSON Schema](./TENON_generator.schema.json)

The example is an extension payload, not a complete GLB. In a GLB, the payload is
the value of `nodes[i].extensions.TENON_generator`, and `TENON_generator` is
listed in `extensionsUsed`.

The example is also a conformance test vector. Its `sha256` is for the
`stable-57d8b1.mjs` text fetched on 2026-11-29; a writer must compute a fresh
hash for the source it actually embeds or references.

## Future work

These are intentionally outside version 1:

- Integrity hashes for runtime dependencies.
- A base URL or loader profile for relative imports.
- A Node.js-specific loader profile.
- The final registered prefix and name.
- Additional output kinds beyond `object3d`.
- An `activePreset` field.
- A consumer-side implementation of the isolated profile; the Exo Polyfork
  plugin is an exporter only and does not execute untrusted source.
