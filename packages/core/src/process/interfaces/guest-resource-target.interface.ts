/** A guest the watchdog measures: its process, and the user it runs as when it has one of its own. */
export interface IGuestResourceTarget {
  pid: number;
  uid?: number | null;
  /** Its own writable directories, measured for disk with the places any user may write. */
  dirs?: string[];
  /** Shared places still open to guests (restricting them failed): only the entries the user owns are counted there. */
  sharedDirs?: string[];
}
