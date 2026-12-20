export interface Student {
  nim: string;
  name: string;
  class: string;
  /** Hanya diisi untuk pengelola (GET /api/students); tidak pernah memuat PIN atau hash-nya. */
  hasPin?: boolean;
}
