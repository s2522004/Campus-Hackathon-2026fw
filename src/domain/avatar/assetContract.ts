import type { AnimationId } from "./animationCatalog";

// Only public or already acquired assets belong in a renderer manifest.
export interface AssetManifest {
  readonly schemaVersion: 1;
  readonly assets: readonly {
    readonly assetKey: string;
    readonly version: string;
    readonly license: string;
    readonly modelIds: readonly string[];
    readonly slot?: string;
    readonly anchor?: string;
    readonly clips: readonly AnimationId[];
  }[];
}
