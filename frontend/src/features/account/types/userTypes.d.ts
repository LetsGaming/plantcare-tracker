interface LoginData {
  username: string;
  password: string;
}

type RegisterData = LoginData;

interface LoginResponse {
  accessToken: string;
}

interface EditProfile {
  currentPassword?: string;
  username?: string;
  password?: string;
  passwordConfirmation?: string;
}

/** Roles supported by V2: "guest" is read-only, "admin" has full access */
type UserRole = "admin" | "user" | "guest";

interface AuthToken {
  id: number;
  username: string;
  role: UserRole;
}
