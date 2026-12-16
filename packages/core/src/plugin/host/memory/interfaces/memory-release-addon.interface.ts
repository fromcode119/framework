/** What `native/memory-release` exports; see its `lib.rs`. */
export interface IMemoryReleaseAddon {
  release?: () => boolean;
  setAside?: () => void;
  settle?: () => void;
  bringBack?: () => void;
}
