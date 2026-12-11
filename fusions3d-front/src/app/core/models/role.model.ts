export interface Role {
  _id: string;
  name: string;
  isActive: boolean;
  deletedAt: string | null;
  /** Usuarios no eliminados con este rol (solo en el listado paginado). */
  usersCount?: number;
}

export interface RolePayload {
  name: string;
}

export type RoleUpdatePayload = Partial<RolePayload>;
