export interface UserData {
  id: number;
  username: string;
  password: string;
  role: string;
}

export interface RemovedImageFile {
  entityType: 'plant' | 'substrate';
  url: string;
}

export interface AccountDeleter {
  deleteAccount(userId: number): Promise<RemovedImageFile[] | null>;
}

export interface ImageFileRemover {
  removeFiles(images: readonly RemovedImageFile[]): Promise<void>;
}

export interface UserRepository {
  findById(userId: number): Promise<UserData | null>;
  findByUsername(username: string): Promise<UserData | null>;
  create(username: string, hashedPassword: string): Promise<{ id: number; username: string }>;
  update(userId: number, fields: Partial<Record<string, unknown>>): Promise<boolean>;
  /** Writes only while the stored hash still equals `expectedOldHash`; keeps sessions. */
  updatePasswordHash(userId: number, expectedOldHash: string, newHash: string): Promise<boolean>;
  delete(userId: number): Promise<boolean>;
}
