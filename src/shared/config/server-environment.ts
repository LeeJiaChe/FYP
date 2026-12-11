import { STUDENT_EMAIL_DOMAIN } from "../validation/student-identity";
import { z } from "zod";

const SECRET_MINIMUM_LENGTH = 32;
const TEST_DATABASE_CONFIRMATION = "FYP_BUS_INTEGRATION";

type EnvironmentSource = Readonly<Record<string, string | undefined>>;

const postgresUrlSchema = z
  .string()
  .trim()
  .min(1)
  .url()
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === "postgres:" || protocol === "postgresql:";
  }, "must be a PostgreSQL URL");

const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  }, "must be an HTTP(S) URL");

const hostedDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .regex(/^[a-z0-9.-]+$/, "must be a valid hosted domain");

const googleClientIdSchema = z
  .string()
  .trim()
  .default("")
  .refine(
    (value) => !value || value.endsWith(".apps.googleusercontent.com"),
    "must be a Google OAuth Web Client ID",
  );

const emailFromSchema = z
  .string()
  .trim()
  .default("")
  .refine((value) => {
    if (!value) return true;
    const bracketed = value.match(/<([^<>]+)>$/)?.[1];
    return z.email().safeParse(bracketed ?? value).success;
  }, "must contain a valid sender email address");

const secretSchema = z.string().min(SECRET_MINIMUM_LENGTH);

function databaseIdentity(url: URL): string {
  return `${url.protocol}//${url.hostname}:${url.port}/${decodeURIComponent(
    url.pathname.slice(1),
  )}`;
}

const rawServerEnvironmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: postgresUrlSchema,
    JWT_SECRET: secretSchema,
    QR_SECRET: secretSchema,
    REALTIME_URL: httpUrlSchema,
    REALTIME_SERVICE_SECRET: secretSchema,
    TEST_DATABASE_URL: postgresUrlSchema.optional(),
    TEST_DATABASE_CONFIRM: z.string().optional(),
    FYP_FIXTURE_ROOT: z.string().optional(),
    GOOGLE_TRAFFIC_ETA_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((val) => val === "true"),
    GOOGLE_MAPS_ROUTES_API_KEY: z.string().default(""),
    GEMINI_OPERATIONS_ASSISTANT_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    GEMINI_API_KEY: z.string().default(""),
    GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.8-flash"),
    NEXT_PUBLIC_GOOGLE_CLIENT_ID: googleClientIdSchema,
    GOOGLE_STUDENT_HOSTED_DOMAIN: z.preprocess(
      (value) => typeof value === "string" && !value.trim() ? undefined : value,
      hostedDomainSchema.optional(),
    ),
    GOOGLE_STUDENT_EMAIL_DOMAIN: hostedDomainSchema.default(STUDENT_EMAIL_DOMAIN),
    DEMO_STUDENT_PASSWORD_LOGIN_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    RESEND_API_KEY: z
      .string()
      .trim()
      .default("")
      .refine((value) => !value || value.length >= 10, "must be a valid API key"),
    EMAIL_FROM: emailFromSchema,
    APP_BASE_URL: httpUrlSchema.refine((value) => {
      const url = new URL(value);
      return url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password;
    }, "must be an origin without credentials, path, query, or fragment").default("http://localhost:3000"),
  })
  .superRefine((environment, context) => {
    const secrets = [
      ["JWT_SECRET", environment.JWT_SECRET],
      ["QR_SECRET", environment.QR_SECRET],
      ["REALTIME_SERVICE_SECRET", environment.REALTIME_SERVICE_SECRET],
    ] as const;

    for (let left = 0; left < secrets.length; left += 1) {
      for (let right = left + 1; right < secrets.length; right += 1) {
        if (secrets[left]?.[1] === secrets[right]?.[1]) {
          context.addIssue({
            code: "custom",
            path: [secrets[right]?.[0] ?? "secret"],
            message: "must be distinct from every other signing/service secret",
          });
        }
      }
    }

    const hasTestUrl = environment.TEST_DATABASE_URL !== undefined;
    const hasTestConfirmation = environment.TEST_DATABASE_CONFIRM !== undefined;
    if (hasTestUrl !== hasTestConfirmation) {
      context.addIssue({
        code: "custom",
        path: [hasTestUrl ? "TEST_DATABASE_CONFIRM" : "TEST_DATABASE_URL"],
        message: "must be provided together with the other test database setting",
      });
    }

    if (
      environment.TEST_DATABASE_CONFIRM !== undefined &&
      environment.TEST_DATABASE_CONFIRM !== TEST_DATABASE_CONFIRMATION
    ) {
      context.addIssue({
        code: "custom",
        path: ["TEST_DATABASE_CONFIRM"],
        message: `must equal ${TEST_DATABASE_CONFIRMATION}`,
      });
    }

    if (environment.TEST_DATABASE_URL !== undefined) {
      const testDatabase = new URL(environment.TEST_DATABASE_URL);
      const databaseName = decodeURIComponent(testDatabase.pathname.slice(1));
      if (!/(?:^|_)test$/.test(databaseName)) {
        context.addIssue({
          code: "custom",
          path: ["TEST_DATABASE_URL"],
          message: "database name must end in _test",
        });
      }

      if (
        !environment.FYP_FIXTURE_ROOT &&
        databaseIdentity(testDatabase) ===
        databaseIdentity(new URL(environment.DATABASE_URL))
      ) {
        context.addIssue({
          code: "custom",
          path: ["TEST_DATABASE_URL"],
          message: "must differ from DATABASE_URL",
        });
      }
    }


    const mailFields = [environment.RESEND_API_KEY, environment.EMAIL_FROM];
    if (mailFields.some(Boolean) && !mailFields.every(Boolean)) {
      context.addIssue({
        code: "custom",
        path: [environment.RESEND_API_KEY ? "EMAIL_FROM" : "RESEND_API_KEY"],
        message: "must be configured together with the other email setting",
      });
    }
    if (
      environment.NODE_ENV === "production" &&
      mailFields.every(Boolean) &&
      (new URL(environment.APP_BASE_URL).protocol !== "https:" ||
        ["localhost", "127.0.0.1", "::1"].includes(
          new URL(environment.APP_BASE_URL).hostname,
        ))
    ) {
      context.addIssue({
        code: "custom",
        path: ["APP_BASE_URL"],
        message:
          "must be a non-local HTTPS origin when production email is configured",
      });
    }
  });

export interface ServerEnvironment {
  readonly runtime: "development" | "test" | "production";
  readonly database: {
    readonly url: string;
  };
  readonly session: {
    readonly signingSecret: string;
  };
  readonly qr: {
    readonly signingSecret: string;
  };
  readonly realtime: {
    readonly serviceUrl: string;
    readonly serviceSecret: string;
  };
  readonly integrationTest: {
    readonly databaseUrl?: string;
    readonly confirmed: boolean;
  };
  readonly googleTrafficEta: {
    readonly enabled: boolean;
    readonly apiKey: string;
  };
  readonly geminiOperations: {
    readonly enabled: boolean;
    readonly apiKey: string;
    readonly model: string;
  };
  readonly googleStudent: {
    readonly clientId: string;
    readonly hostedDomain: string;
    readonly emailDomain: string;
    readonly configured: boolean;
  };
  readonly demoAuth: {
    readonly studentPasswordLoginEnabled: boolean;
  };
  readonly transactionalEmail: {
    readonly resendApiKey: string;
    readonly from: string;
    readonly appBaseUrl: string;
    readonly configured: boolean;
  };
}

export class ServerEnvironmentValidationError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid server environment:\n- ${problems.join("\n- ")}`);
    this.name = "ServerEnvironmentValidationError";
  }
}

export function parseServerEnvironment(
  source: EnvironmentSource,
): ServerEnvironment {
  const result = rawServerEnvironmentSchema.safeParse(source);
  if (!result.success) {
    throw new ServerEnvironmentValidationError(
      result.error.issues.map((issue) => {
        const path = issue.path.join(".") || "environment";
        return `${path}: ${issue.message}`;
      }),
    );
  }

  const environment = result.data;
  return Object.freeze({
    runtime: environment.NODE_ENV,
    database: Object.freeze({ url: environment.DATABASE_URL }),
    session: Object.freeze({ signingSecret: environment.JWT_SECRET }),
    qr: Object.freeze({ signingSecret: environment.QR_SECRET }),
    realtime: Object.freeze({
      serviceUrl: environment.REALTIME_URL.replace(/\/$/, ""),
      serviceSecret: environment.REALTIME_SERVICE_SECRET,
    }),
    integrationTest: Object.freeze({
      databaseUrl: environment.TEST_DATABASE_URL,
      confirmed:
        environment.TEST_DATABASE_CONFIRM === TEST_DATABASE_CONFIRMATION,
    }),
    googleTrafficEta: Object.freeze({
      enabled: environment.GOOGLE_TRAFFIC_ETA_ENABLED,
      apiKey: environment.GOOGLE_MAPS_ROUTES_API_KEY,
    }),
    geminiOperations: Object.freeze({
      enabled: environment.GEMINI_OPERATIONS_ASSISTANT_ENABLED,
      apiKey: environment.GEMINI_API_KEY,
      model: environment.GEMINI_MODEL,
    }),
    googleStudent: Object.freeze({
      clientId: environment.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
      hostedDomain: environment.GOOGLE_STUDENT_HOSTED_DOMAIN ?? "",
      emailDomain: environment.GOOGLE_STUDENT_EMAIL_DOMAIN,
      configured: Boolean(environment.NEXT_PUBLIC_GOOGLE_CLIENT_ID && environment.GOOGLE_STUDENT_HOSTED_DOMAIN),
    }),
    demoAuth: Object.freeze({
      studentPasswordLoginEnabled:
        environment.NODE_ENV !== "production" &&
        environment.DEMO_STUDENT_PASSWORD_LOGIN_ENABLED,
    }),
    transactionalEmail: Object.freeze({
      resendApiKey: environment.RESEND_API_KEY,
      from: environment.EMAIL_FROM,
      appBaseUrl: environment.APP_BASE_URL.replace(/\/$/, ""),
      configured:
        environment.RESEND_API_KEY.length > 0 && environment.EMAIL_FROM.length > 0,
    }),
  });
}
