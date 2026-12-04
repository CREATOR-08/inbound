
import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { syncGoogleTokensToBackend } from "@/lib/google-token-sync";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured");
}

const pool = new Pool({
  connectionString,
});

const syncGoogleAccount = async (
  account: {
    providerId: string;
    userId: string;
    accessToken?: string | null;
    refreshToken?: string | null;
    accessTokenExpiresAt?: Date | null;
  },
  
  endpointContext: {
    context: {
      internalAdapter: {
        findUserById: (userId: string) => Promise<{ email: string } | null>;
      };
    };
  } | null,
) => {
  if (account.providerId !== "google" || !account.accessToken?.trim()) return;

  try {
    if (!endpointContext) {
      throw new Error("Google account token sync requires an auth request context.");
    }

    const user = await endpointContext.context.internalAdapter.findUserById(
      account.userId,
    );
    if (!user?.email) {
      throw new Error("Google account token sync could not resolve the user.");
    }

    await syncGoogleTokensToBackend({
      email: user.email,
      accessToken: account.accessToken,
      accessTokenExpiresAt: account.accessTokenExpiresAt,
      refreshToken: account.refreshToken,
    });
  } catch (error) {
    console.error(
      "[Better Auth] Google token sync failed after account creation; continuing OAuth sign-in.",
      {
        providerId: account.providerId,
        userId: account.userId,
        error:
          error instanceof Error
            ? { name: error.name, message: error.message, stack: error.stack }
            : error,
      },
    );
  }
};


export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,

  database: pool,

  logger: {
    level: "warn",
    log: (level, message, ...args) => {
      if (level === "error" || level === "warn") {
        console.error(`[Better Auth] ${level.toUpperCase()}: ${message}`, ...args);
      }
    },
  },

  emailAndPassword: {
    enabled: false,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
  },
  trustedOrigins: [
    "https://inboundai.me",
    "http://localhost:3000",
  ],
  advanced: {
    useSecureCookies: true,
    defaultCookieAttributes: {
      httpOnly: true,
      secure: true,
      sameSite: "none",
    },
    crossSubDomainCookies: {
      enabled: process.env.NODE_ENV === "production",
      domain: "inboundai.me",
    },
  },

  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      accessType: "offline",
      prompt: "select_account consent",
      scope: [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.modify",
        "https://www.googleapis.com/auth/gmail.send",
        "https://www.googleapis.com/auth/calendar.events",
        "https://www.googleapis.com/auth/calendar",
      ],
    },
  },

  databaseHooks: {
    account: {
      update: {
        before: async (account) => {
          if (
            "refreshToken" in account &&
            (account.refreshToken == null || account.refreshToken.trim() === "")
          ) {
            return { data: { refreshToken: undefined } };
          }
        },
        after: syncGoogleAccount,
      },
      create: {
        after: syncGoogleAccount,
      },
    },
  },
});
