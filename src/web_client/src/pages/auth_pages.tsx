import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldError, FieldHint, FieldLabel } from '@/components/ui/field';
import { InputField, InputPrefixLabel, InputRoot, PasswordInput } from '@/components/ui/input';
import { LayoutContainer } from '@/components/ui/layout';
import { PasswordStrength, PasswordStrengthLabel, PasswordStrengthMeter } from '@/components/ui/password-strength';
import { toast } from '@/components/ui/toast';
import { api_client, api_error, error_message } from '../api/api_client';
import { save_session } from '../api/auth_store';
import type { medal } from '../api/social_types';
import { BrandMark } from '../components/app/brand_mark';
import { LocationFields } from '../components/app/location_fields';
import { MedalRow } from '../components/app/medal_row';
import { use_document_title } from '../hooks/use_document_title';
import { use_countries } from '../hooks/use_social';
import { min_password_length, nickname_pattern } from '../shared/format_utils';
import { check_location, country_flag_url, medal_icon_url, region_flag_url, region_name } from '../shared/geo_data';

function safe_next(raw: string | null): string {
  // Only same-site paths, never "//host" or a scheme.
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
}

function AuthFrame({ title, description, children, footer }: { title: string; description: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <LayoutContainer width="narrow" center>
      <Card variant="elevated" density="comfortable" className="mx-auto w-full max-w-md">
        <CardHeader>
          <BrandMark className="mb-3" />
          <CardTitle className="font-heading font-semibold tracking-tight text-3xl">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">{footer}</CardFooter>
      </Card>
    </LayoutContainer>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [nickname, set_nickname] = useState('');
  const [password, set_password] = useState('');
  const [error, set_error] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  use_document_title('Log in');

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    set_busy(true);
    set_error(null);
    try {
      const response = await api_client.login({ nickname: nickname.trim().toLowerCase(), password });
      save_session(response.access_token, response.user);
      toast.success(`Welcome back, ${response.user.nickname}`);
      navigate(safe_next(search.get('next')), { replace: true });
    } catch (cause) {
      set_error(cause instanceof api_error && cause.status_code === 401 ? 'Wrong nickname or password.' : error_message(cause));
    } finally {
      set_busy(false);
    }
  };

  return (
    <AuthFrame
      title="Welcome back"
      description="Log in to race, keep your streak and claim missions."
      footer={<span>New here? <Link to={`/register${search.get('next') ? `?next=${encodeURIComponent(search.get('next') ?? '/')}` : ''}`} className="font-medium text-link hover:underline">Create an account</Link></span>}
    >
      <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
        <Field>
          <FieldLabel>Nickname</FieldLabel>
          <InputRoot size="lg">
            <InputPrefixLabel>@</InputPrefixLabel>
            <InputField name="nickname" autoComplete="username" value={nickname} onChange={(event) => set_nickname(event.target.value)} required autoFocus />
          </InputRoot>
        </Field>
        <Field>
          <FieldLabel>Password</FieldLabel>
          <PasswordInput size="lg" name="password" autoComplete="current-password" value={password} onChange={(event) => set_password(event.target.value)} required />
        </Field>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" size="lg" loading={busy}>Log in</Button>
      </form>
    </AuthFrame>
  );
}

export interface register_form_state {
  nickname: string;
  password: string;
  country_code: string;
  region_code: string;
}

export interface register_errors {
  nickname?: string;
  password?: string;
  country_code?: string;
  region_code?: string;
}

/** Client-side checks that mirror the server's: used for inline errors before submitting. */
export function validate_registration(form: register_form_state, known_countries?: ReadonlySet<string>): { errors: register_errors; payload: { nickname: string; password: string; country_code: string; region_code: string | null } | null } {
  const errors: register_errors = {};
  const nickname = form.nickname.trim().toLowerCase();
  if (!nickname_pattern.test(nickname)) errors.nickname = '3 to 20 characters: lowercase letters, digits and _.';
  if (form.password.length < min_password_length) errors.password = `At least ${min_password_length} characters.`;
  const location = check_location({ country_code: form.country_code, region_code: form.region_code }, known_countries);
  Object.assign(errors, location.errors);
  const ok = Object.keys(errors).length === 0 && location.country_code !== null;
  return { errors, payload: ok ? { nickname, password: form.password, country_code: location.country_code!, region_code: location.region_code } : null };
}

/** The medals a new runner starts with, shown live while the form is filled. */
export function preview_medals(country_code: string, region_code: string, country_name?: string): medal[] {
  const medals: medal[] = [];
  if (country_code) medals.push({ medal_id: `country_${country_code.toLowerCase()}`, kind: 'country', label: country_name ?? country_code, icon_url: country_flag_url(country_code) });
  if (country_code === 'ES' && region_code) medals.push({ medal_id: `region_${region_code.toLowerCase()}`, kind: 'region', label: region_name(region_code) ?? region_code, icon_url: region_flag_url(region_code) });
  medals.push({ medal_id: 'level', kind: 'level', label: 'Level 1', icon_url: medal_icon_url('level_novice') });
  return medals;
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const countries = use_countries();
  const [form, set_form] = useState<register_form_state>({ nickname: '', password: '', country_code: '', region_code: '' });
  const [errors, set_errors] = useState<register_errors>({});
  const [server_error, set_server_error] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  use_document_title('Create account');
  const known = useMemo(() => new Set((countries.data ?? []).map((country) => country.code)), [countries.data]);
  const country_name = countries.data?.find((country) => country.code === form.country_code)?.name_en;
  const medals = preview_medals(form.country_code, form.region_code, country_name);

  const update = (patch: Partial<register_form_state>): void => {
    set_form((previous) => ({ ...previous, ...patch }));
    set_errors((previous) => {
      const next = { ...previous };
      for (const key of Object.keys(patch)) delete next[key as keyof register_errors];
      return next;
    });
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    set_server_error(null);
    const checked = validate_registration(form, known);
    set_errors(checked.errors);
    if (!checked.payload) return;
    set_busy(true);
    try {
      const response = await api_client.register(checked.payload);
      save_session(response.access_token, response.user);
      toast.success('Account created', { description: 'Your first daily race is waiting.' });
      navigate(safe_next(search.get('next')), { replace: true });
    } catch (cause) {
      if (cause instanceof api_error && cause.status_code === 409) set_errors({ nickname: 'That nickname is taken.' });
      else set_server_error(error_message(cause));
    } finally {
      set_busy(false);
    }
  };

  return (
    <AuthFrame
      title="Join the race"
      description="One daily race, the whole of Wikipedia, and a streak to protect."
      footer={<span>Already racing? <Link to="/login" className="font-medium text-link hover:underline">Log in</Link></span>}
    >
      <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
        <Field hasError={Boolean(errors.nickname)}>
          <FieldLabel required>Nickname</FieldLabel>
          <InputRoot size="lg">
            <InputPrefixLabel>@</InputPrefixLabel>
            <InputField name="nickname" autoComplete="username" value={form.nickname} onChange={(event) => update({ nickname: event.target.value.toLowerCase() })} maxLength={20} autoFocus />
          </InputRoot>
          {errors.nickname ? <FieldError>{errors.nickname}</FieldError> : <FieldHint>Lowercase letters, digits and _. This is your @handle.</FieldHint>}
        </Field>
        <Field hasError={Boolean(errors.password)}>
          <FieldLabel required>Password</FieldLabel>
          <PasswordInput size="lg" name="password" autoComplete="new-password" value={form.password} onChange={(event) => update({ password: event.target.value })} />
          <PasswordStrength value={form.password}>
            <PasswordStrengthMeter />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">{errors.password ?? `At least ${min_password_length} characters`}</span>
              <PasswordStrengthLabel placeholder="-" />
            </div>
          </PasswordStrength>
        </Field>
        <LocationFields
          country_code={form.country_code}
          region_code={form.region_code}
          on_country_change={(code) => update({ country_code: code, region_code: code === 'ES' ? form.region_code : '' })}
          on_region_change={(code) => update({ region_code: code })}
          errors={errors}
        />
        <div className="rounded-md bg-muted/50 p-3 ring-1 ring-inset ring-border">
          <div className="eyebrow mb-2">Your medals</div>
          <MedalRow medals={medals} label="Medal preview" />
        </div>
        {server_error ? <p role="alert" className="text-sm text-destructive">{server_error}</p> : null}
        <Button type="submit" size="lg" loading={busy}>Create account</Button>
      </form>
    </AuthFrame>
  );
}
