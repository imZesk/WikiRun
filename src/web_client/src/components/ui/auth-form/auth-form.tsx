// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Divider } from "@/components/ui/divider"
import { Field, FieldLabel } from "@/components/ui/field"
import { Form, FormActions } from "@/components/ui/form"
import { InputRoot, InputField, PasswordInput } from "@/components/ui/input"
import {
  PasswordStrength,
  PasswordStrengthMeter,
  PasswordStrengthLabel,
} from "@/components/ui/password-strength"
import { useDensity, useDomain, ControlSizeProvider, type Density } from "@/lib/density"
import { tv } from "@/lib/tv"

import {
  AppleLogo,
  DiscordLogo,
  GithubLogo,
  GoogleLogo,
  InstagramLogo,
  LinkedinLogo,
  XLogo,
  YoutubeLogo,
} from "@/lib/brand-logos"

export const authFormVariants = tv({
  slots: {
    root: "flex w-full flex-col",
    header: "flex flex-col gap-1.5 text-center",
    title: "font-semibold tracking-tight text-foreground text-balance",
    description: "text-sm text-pretty text-muted-foreground",
    social:
      "grid grid-cols-1 gap-2 sm:grid-cols-[repeat(var(--auth-providers,3),minmax(0,1fr))]",
    providerStack: "flex flex-col gap-2.5",
    legal: "text-center text-xs leading-relaxed text-balance text-muted-foreground",
    socialFooter:
      "flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground",
    socialLink:
      "flex items-center gap-1.5 rounded-sm font-medium outline-none transition-colors duration-fast ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface,var(--background))]",
    labelRow: "flex items-center justify-between",
    forgot:
      "rounded-sm text-sm font-medium text-foreground outline-none transition-colors duration-fast ease-out hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface,var(--background))]",
    check: "flex cursor-pointer select-none items-center gap-2 text-sm text-muted-foreground",
    footer: "text-center text-sm text-muted-foreground",
    footerLink:
      "rounded-sm font-medium text-foreground outline-none transition-colors duration-fast ease-out hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface,var(--background))]",
  },
  variants: {
    variant: {
      card: {
        root: "max-w-sm rounded-2xl text-card-foreground shadow-xs ring-1 ring-edge",
      },
      bare: {},
    },
    density: {
      compact: { root: "gap-4", title: "text-lg" },
      comfortable: { root: "gap-6", title: "text-xl" },
    },
  },
  compoundVariants: [
    { variant: "card", density: "compact", class: { root: "p-4" } },
    { variant: "card", density: "comfortable", class: { root: "p-6" } },
  ],
  defaultVariants: {
    variant: "card",
    density: "compact",
  },
})

export type AuthProvider = "google" | "github" | "apple" | "discord"

const PROVIDER_META: Record<AuthProvider, { label: string; icon: typeof GoogleLogo }> = {
  google: { label: "Google", icon: GoogleLogo },
  github: { label: "GitHub", icon: GithubLogo },
  apple: { label: "Apple", icon: AppleLogo },
  discord: { label: "Discord", icon: DiscordLogo },
}

const PROVIDERS: AuthProvider[] = ["google", "github", "apple"]

export interface AuthFormLabels {
  continueWith: string
  signInWith: string
  email: string
  emailPlaceholder: string
  password: string
  passwordPlaceholder: string
  newPasswordPlaceholder: string
  passwordHint: string
  name: string
  namePlaceholder: string
  forgotPassword: string
  rememberMe: string
  signIn: string
  signUp: string
  createAccount: string
  noAccount: string
  haveAccount: string
  loginDivider: string
  signUpDivider: string
  or: string
  socialLinks: string
}

const DEFAULT_LABELS: AuthFormLabels = {
  continueWith: "Continue with {provider}",
  signInWith: "Sign in with {provider}",
  email: "Email",
  emailPlaceholder: "you@company.com",
  password: "Password",
  passwordPlaceholder: "Enter your password",
  newPasswordPlaceholder: "Create a password",
  passwordHint: "Use 8+ characters with a mix of letters, numbers & symbols.",
  name: "Full name",
  namePlaceholder: "Jane Cooper",
  forgotPassword: "Forgot password?",
  rememberMe: "Remember me for 30 days",
  signIn: "Sign in",
  signUp: "Sign up",
  createAccount: "Create account",
  noAccount: "Don't have an account?",
  haveAccount: "Already have an account?",
  loginDivider: "or continue with email",
  signUpDivider: "or sign up with email",
  or: "or",
  socialLinks: "Social links",
}

function withProvider(phrase: string, provider: string) {
  return phrase.replace("{provider}", provider)
}

function useAuthActionSize() {
  return useDomain() === "marketing" ? "lg" : "sm"
}

function SocialRow({
  onProvider,
  providers,
  labels,
  slots,
}: {
  onProvider?: (provider: AuthProvider) => void
  providers: AuthProvider[]
  labels: AuthFormLabels
  slots: ReturnType<typeof authFormVariants>
}) {
  const size = useAuthActionSize()
  return (
    <ControlSizeProvider size={size}>
      <div
        className={slots.social()}
        data-control-size={size}
        style={{ ["--auth-providers" as string]: providers.length }}
      >
        {providers.map((id) => {
          const { label, icon: Icon } = PROVIDER_META[id]
          return (
            <Button
              key={id}
              type="button"
              variant="outline"
              aria-label={withProvider(labels.continueWith, label)}
              onClick={() => onProvider?.(id)}
            >
              <Icon />
              <span className="sm:hidden">{label}</span>
            </Button>
          )
        })}
      </div>
    </ControlSizeProvider>
  )
}

export interface LoginFormData {
  email: string
  password: string
  remember: boolean
}

export interface LoginFormProps extends Omit<React.ComponentProps<"div">, "onSubmit" | "title"> {
  title?: React.ReactNode
  description?: React.ReactNode
  variant?: "card" | "bare"
  density?: Density
  showSocial?: boolean
  providers?: AuthProvider[]
  onSubmit?: (data: LoginFormData) => void | Promise<void>
  onProvider?: (provider: AuthProvider) => void
  forgotHref?: string
  signUpHref?: string
  labels?: Partial<AuthFormLabels>
}

export function LoginForm({
  title = "Welcome back",
  description = "Sign in to your account to continue.",
  showSocial = true,
  providers = PROVIDERS,
  variant,
  density,
  onSubmit,
  onProvider,
  forgotHref = "#",
  signUpHref = "#",
  labels: labelsProp,
  className,
  ...props
}: LoginFormProps) {
  const resolvedDensity = useDensity(density)
  const slots = authFormVariants({ variant, density: resolvedDensity })
  const labels = { ...DEFAULT_LABELS, ...labelsProp }
  const [data, setData] = React.useState<LoginFormData>({
    email: "",
    password: "",
    remember: false,
  })
  const [loading, setLoading] = React.useState(false)

  function update<K extends keyof LoginFormData>(key: K, value: LoginFormData[K]) {
    setData((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    try {
      await Promise.resolve(onSubmit?.(data))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div data-slot="login-form" className={slots.root({ className })} {...props}>
      {(title != null || description != null) && (
        <div className={slots.header()}>
          {title != null && <h3 className={slots.title()}>{title}</h3>}
          {description != null && <p className={slots.description()}>{description}</p>}
        </div>
      )}

      {showSocial && (
        <>
          <SocialRow onProvider={onProvider} providers={providers} labels={labels} slots={slots} />
          <Divider>{labels.loginDivider}</Divider>
        </>
      )}

      <Form density={resolvedDensity} onSubmit={handleSubmit}>
        <Field>
          <FieldLabel required>{labels.email}</FieldLabel>
          <InputRoot>
            <InputField
              type="email"
              autoComplete="email"
              placeholder={labels.emailPlaceholder}
              required
              value={data.email}
              onChange={(event) => update("email", event.target.value)}
            />
          </InputRoot>
        </Field>

        <Field>
          <div className={slots.labelRow()}>
            <FieldLabel required>{labels.password}</FieldLabel>
            <a href={forgotHref} className={slots.forgot()}>
              {labels.forgotPassword}
            </a>
          </div>
          <PasswordInput
            autoComplete="current-password"
            placeholder={labels.passwordPlaceholder}
            required
            value={data.password}
            onChange={(event) => update("password", event.target.value)}
          />
        </Field>

        <label className={slots.check()}>
          <Checkbox
            checked={data.remember}
            onCheckedChange={(checked) => update("remember", checked === true)}
          />
          {labels.rememberMe}
        </label>

        <FormActions align="stack">
          <Button type="submit" loading={loading}>
            {labels.signIn}
          </Button>
        </FormActions>
      </Form>

      <p className={slots.footer()}>
        {labels.noAccount}{" "}
        <a href={signUpHref} className={slots.footerLink()}>
          {labels.signUp}
        </a>
      </p>
    </div>
  )
}

export interface SignUpFormData {
  name: string
  email: string
  password: string
  acceptedTerms: boolean
}

export interface SignUpFormProps extends Omit<React.ComponentProps<"div">, "onSubmit" | "title"> {
  title?: React.ReactNode
  description?: React.ReactNode
  variant?: "card" | "bare"
  density?: Density
  showSocial?: boolean
  providers?: AuthProvider[]
  onSubmit?: (data: SignUpFormData) => void | Promise<void>
  onProvider?: (provider: AuthProvider) => void
  signInHref?: string
  termsHref?: string
  privacyHref?: string
  termsLabel?: React.ReactNode
  labels?: Partial<AuthFormLabels>
}

export function SignUpForm({
  title = "Create your account",
  description = "Start your free trial. No credit card required.",
  showSocial = true,
  providers = PROVIDERS,
  variant,
  density,
  onSubmit,
  onProvider,
  signInHref = "#",
  termsHref = "#",
  privacyHref = "#",
  termsLabel,
  labels: labelsProp,
  className,
  ...props
}: SignUpFormProps) {
  const resolvedDensity = useDensity(density)
  const slots = authFormVariants({ variant, density: resolvedDensity })
  const labels = { ...DEFAULT_LABELS, ...labelsProp }
  const [data, setData] = React.useState<SignUpFormData>({
    name: "",
    email: "",
    password: "",
    acceptedTerms: false,
  })
  const [loading, setLoading] = React.useState(false)

  function update<K extends keyof SignUpFormData>(key: K, value: SignUpFormData[K]) {
    setData((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    try {
      await Promise.resolve(onSubmit?.(data))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div data-slot="sign-up-form" className={slots.root({ className })} {...props}>
      {(title != null || description != null) && (
        <div className={slots.header()}>
          {title != null && <h3 className={slots.title()}>{title}</h3>}
          {description != null && <p className={slots.description()}>{description}</p>}
        </div>
      )}

      {showSocial && (
        <>
          <SocialRow onProvider={onProvider} providers={providers} labels={labels} slots={slots} />
          <Divider>{labels.signUpDivider}</Divider>
        </>
      )}

      <Form density={resolvedDensity} onSubmit={handleSubmit}>
        <Field>
          <FieldLabel required>{labels.name}</FieldLabel>
          <InputRoot>
            <InputField
              autoComplete="name"
              placeholder={labels.namePlaceholder}
              required
              value={data.name}
              onChange={(event) => update("name", event.target.value)}
            />
          </InputRoot>
        </Field>

        <Field>
          <FieldLabel required>{labels.email}</FieldLabel>
          <InputRoot>
            <InputField
              type="email"
              autoComplete="email"
              placeholder={labels.emailPlaceholder}
              required
              value={data.email}
              onChange={(event) => update("email", event.target.value)}
            />
          </InputRoot>
        </Field>

        <Field>
          <FieldLabel required>{labels.password}</FieldLabel>
          <PasswordInput
            autoComplete="new-password"
            placeholder={labels.newPasswordPlaceholder}
            required
            value={data.password}
            onChange={(event) => update("password", event.target.value)}
          />
          <PasswordStrength value={data.password} className="mt-1.5">
            <PasswordStrengthMeter />
            <PasswordStrengthLabel placeholder={labels.passwordHint} />
          </PasswordStrength>
        </Field>

        <label className={slots.check()}>
          <Checkbox
            className="mt-0.5 self-start"
            checked={data.acceptedTerms}
            onCheckedChange={(checked) => update("acceptedTerms", checked === true)}
          />
          <span className="text-pretty">
            {termsLabel ?? (
              <>
                I agree to the{" "}
                <a href={termsHref} className={slots.footerLink()}>
                  Terms
                </a>{" "}
                and{" "}
                <a href={privacyHref} className={slots.footerLink()}>
                  Privacy Policy
                </a>
                .
              </>
            )}
          </span>
        </label>

        <FormActions align="stack">
          <Button
            type="submit"
            loading={loading}
            disabled={!data.acceptedTerms}
          >
            {labels.createAccount}
          </Button>
        </FormActions>
      </Form>

      <p className={slots.footer()}>
        {labels.haveAccount}{" "}
        <a href={signInHref} className={slots.footerLink()}>
          {labels.signIn}
        </a>
      </p>
    </div>
  )
}

export type SocialNetwork = "x" | "discord" | "youtube" | "instagram" | "github" | "linkedin"

export interface SocialLink {
  network: SocialNetwork
  href: string
  label?: string
}

const SOCIAL_META: Record<
  SocialNetwork,
  { label: string; icon: typeof GoogleLogo }
> = {
  x: { label: "X", icon: XLogo },
  discord: { label: "Discord", icon: DiscordLogo },
  youtube: { label: "YouTube", icon: YoutubeLogo },
  instagram: { label: "Instagram", icon: InstagramLogo },
  github: { label: "GitHub", icon: GithubLogo },
  linkedin: { label: "LinkedIn", icon: LinkedinLogo },
}

export interface ProviderFormProps extends Omit<React.ComponentProps<"div">, "onSubmit" | "title"> {
  title?: React.ReactNode
  description?: React.ReactNode
  variant?: "card" | "bare"
  density?: Density
  providers?: AuthProvider[]
  emphasizeFirst?: boolean
  action?: "continue" | "sign-in"
  onProvider?: (provider: AuthProvider) => void
  requireTerms?: boolean
  termsLabel?: React.ReactNode
  termsHref?: string
  privacyHref?: string
  showEmail?: boolean
  emailAction?: React.ReactNode
  onSubmit?: (email: string) => void | Promise<void>
  footer?: React.ReactNode
  social?: SocialLink[]
  labels?: Partial<AuthFormLabels>
}

export function ProviderForm({
  title = "Welcome",
  description = "Sign in or create your account to continue.",
  variant,
  density,
  providers = ["google", "github", "apple"],
  emphasizeFirst = false,
  action = "continue",
  onProvider,
  requireTerms = false,
  termsLabel,
  termsHref = "#",
  privacyHref = "#",
  showEmail = false,
  emailAction = "Continue with email",
  onSubmit,
  footer,
  social,
  labels: labelsProp,
  className,
  ...props
}: ProviderFormProps) {
  const actionSize = useAuthActionSize()
  const resolvedDensity = useDensity(density)
  const slots = authFormVariants({ variant, density: resolvedDensity })
  const labels = { ...DEFAULT_LABELS, ...labelsProp }
  const [email, setEmail] = React.useState("")
  const [accepted, setAccepted] = React.useState(false)
  const [loading, setLoading] = React.useState(false)

  const gated = requireTerms && !accepted

  const phrase = action === "sign-in" ? labels.signInWith : labels.continueWith

  const termsContent =
    termsLabel !== undefined ? (
      termsLabel
    ) : (
      <>
        By continuing, you agree to our{" "}
        <a href={termsHref} className={slots.footerLink()}>
          Terms
        </a>{" "}
        and{" "}
        <a href={privacyHref} className={slots.footerLink()}>
          Privacy Policy
        </a>
        .
      </>
    )

  async function handleEmail(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    try {
      await Promise.resolve(onSubmit?.(email))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div data-slot="provider-form" className={slots.root({ className })} {...props}>
      {(title != null || description != null) && (
        <div className={slots.header()}>
          {title != null && <h3 className={slots.title()}>{title}</h3>}
          {description != null && <p className={slots.description()}>{description}</p>}
        </div>
      )}

      {requireTerms && (
        <label className={slots.check()}>
          <Checkbox
            className="mt-0.5 self-start"
            checked={accepted}
            onCheckedChange={(checked) => setAccepted(checked === true)}
          />
          <span className="text-pretty">{termsContent}</span>
        </label>
      )}

      <ControlSizeProvider size={actionSize}>
        <div className={slots.providerStack()} data-control-size={actionSize}>
          {providers.map((id, index) => {
            const { label, icon: Icon } = PROVIDER_META[id]
            return (
              <Button
                key={id}
                type="button"
                variant={emphasizeFirst && index === 0 ? "primary" : "outline"}
                disabled={gated}
                onClick={() => onProvider?.(id)}
                className="w-full"
              >
                <Icon className="size-5" />
                {withProvider(phrase, label)}
              </Button>
            )
          })}
        </div>
      </ControlSizeProvider>

      {showEmail && (
        <>
          <Divider>{labels.or}</Divider>
          <Form density={resolvedDensity} onSubmit={handleEmail}>
            <Field>
              <FieldLabel>{labels.email}</FieldLabel>
              <InputRoot>
                <InputField
                  type="email"
                  autoComplete="email"
                  placeholder={labels.emailPlaceholder}
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </InputRoot>
            </Field>
            <FormActions align="stack">
              <Button type="submit" loading={loading} disabled={gated}>
                {emailAction}
              </Button>
            </FormActions>
          </Form>
        </>
      )}

      {!requireTerms && termsContent != null && (
        <p className={slots.legal()}>{termsContent}</p>
      )}

      {footer != null && <div className={slots.footer()}>{footer}</div>}

      {social && social.length > 0 && (
        <nav className={slots.socialFooter()} aria-label={labels.socialLinks}>
          {social.map(({ network, href, label }) => {
            const { label: defaultLabel, icon: Icon } = SOCIAL_META[network]
            return (
              <a key={network} href={href} className={slots.socialLink()}>
                <Icon className="size-4" />
                {label ?? defaultLabel}
              </a>
            )
          })}
        </nav>
      )}
    </div>
  )
}
