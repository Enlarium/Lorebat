// The engine's public surface: reading and writing project files, and the engine itself.
export { loadProject, parseEntity, FORMAT_MARKER } from "./io/load.js";
export type { Entity, LoadedEntity, LoadResult, Misplaced } from "./io/load.js";
export { serializeEntity, canonicalText, CanonicalError } from "./io/canonical.js";
export { classifyPath, pathFor, articleBodyPath, ROOT_FILES, TYPED_FOLDERS } from "./io/layout.js";
export type { EntityType, RootType, TypedType, TypedFolder, PathKind } from "./io/layout.js";
export { CURRENT_VERSION, checkVersion, compareVersions, formatVersion } from "./io/version.js";
export { decodeUtf8, encodeUtf8 } from "./io/decode.js";
export { Engine } from "./engine.js";
export { newProjectEntities } from "./io/create.js";
