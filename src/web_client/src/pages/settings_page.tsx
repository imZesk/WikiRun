import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import { Check, Image as ImageIcon, Trash } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldHint, FieldLabel } from '@/components/ui/field';
import { FileUpload, FileUploadDescription, FileUploadDropzone, FileUploadIcon, FileUploadLink, FileUploadTitle } from '@/components/ui/file-upload';
import { InputField, InputRoot } from '@/components/ui/input';
import { LayoutContainer, PageHeader, PageHeaderActions, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { TextareaField, TextareaRoot } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import { error_message } from '../api/api_client';
import { social_api } from '../api/social_api';
import type { my_profile, profile_patch } from '../api/social_types';
import { LocationFields } from '../components/app/location_fields';
import { MedalIcon } from '../components/app/medal_row';
import { PlayerAvatar } from '../components/app/player_avatar';
import { use_document_title } from '../hooks/use_document_title';
import { use_my_profile, use_profile_patch } from '../hooks/use_social';
import { check_location } from '../shared/geo_data';
import { accent_hex, accent_palette } from '../shared/social_format';

const max_upload_bytes = 3 * 1024 * 1024;
const accepted_types = 'image/jpeg,image/png,image/webp,image/gif';

type image_kind = 'avatar' | 'banner';

const crop_size: Record<image_kind, { width: number; height: number }> = {
  avatar: { width: 256, height: 256 },
  banner: { width: 1500, height: 500 },
};

/** Centre crop to the target aspect, exactly like the server does, for an honest preview. */
async function centre_crop_preview(file: File, kind: image_kind): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('That file is not an image we can read.'));
      element.src = url;
    });
    const target = crop_size[kind];
    const scale = Math.max(target.width / image.naturalWidth, target.height / image.naturalHeight);
    const source_width = target.width / scale;
    const source_height = target.height / scale;
    const canvas = document.createElement('canvas');
    canvas.width = kind === 'banner' ? 750 : target.width;
    canvas.height = kind === 'banner' ? 250 : target.height;
    const context = canvas.getContext('2d');
    if (!context) return url;
    context.drawImage(image, (image.naturalWidth - source_width) / 2, (image.naturalHeight - source_height) / 2, source_width, source_height, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function ImageCard({ kind, profile }: { kind: image_kind; profile: my_profile }) {
  const client = useQueryClient();
  const [pending, set_pending] = useState<{ file: File; preview: string } | null>(null);
  const [busy, set_busy] = useState(false);
  const current = kind === 'avatar' ? profile.avatar_url : profile.banner_url;

  const pick = async (files: File[]): Promise<void> => {
    const file = files[0];
    if (!file) return;
    try {
      set_pending({ file, preview: await centre_crop_preview(file, kind) });
    } catch (cause) {
      toast.error(error_message(cause));
    }
  };

  const confirm = async (): Promise<void> => {
    if (!pending) return;
    set_busy(true);
    try {
      await social_api.upload_image(kind, pending.file, pending.file.name);
      toast.success(kind === 'avatar' ? 'Profile photo updated' : 'Banner updated');
      set_pending(null);
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['profile'] });
    } catch (cause) {
      toast.error(error_message(cause));
    } finally {
      set_busy(false);
    }
  };

  const remove = async (): Promise<void> => {
    try {
      await social_api.delete_image(kind);
      toast(kind === 'avatar' ? 'Profile photo removed' : 'Banner removed');
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['profile'] });
    } catch (cause) {
      toast.error(error_message(cause));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{kind === 'avatar' ? 'Profile photo' : 'Banner'}</CardTitle>
        <CardDescription>
          {kind === 'avatar' ? 'Square, cropped to 256 × 256.' : 'Wide, cropped to 1500 × 500.'} JPEG, PNG, WebP or GIF (first frame), up to 3 MB.
        </CardDescription>
      </CardHeader>
      <CardContent className={cn('flex gap-4', kind === 'banner' ? 'flex-col' : 'flex-col sm:flex-row sm:items-center')}>
        {kind === 'avatar' ? (
          <PlayerAvatar size="xl" nickname={profile.nickname} display_name={profile.display_name} avatar_url={current} accent_color={profile.accent_color} className="!size-24 shrink-0 rounded-lg" />
        ) : (
          <div className="aspect-[3/1] w-full overflow-hidden rounded-md bg-muted ring-1 ring-border">
            {current ? <img src={current} alt="Current banner" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-sm text-muted-foreground">No banner yet</div>}
          </div>
        )}
        <FileUpload accept={accepted_types} maxSize={max_upload_bytes} onFiles={(files) => void pick(files)} onReject={(rejections) => toast.error(rejections[0]?.reason === 'size' ? 'That image is larger than 3 MB.' : 'Use a JPEG, PNG, WebP or GIF image.')}>
          <FileUploadDropzone className="flex-1">
            <FileUploadIcon><ImageIcon /></FileUploadIcon>
            <FileUploadTitle>Drop an image or <FileUploadLink>browse</FileUploadLink></FileUploadTitle>
            <FileUploadDescription />
          </FileUploadDropzone>
        </FileUpload>
      </CardContent>
      {current ? (
        <CardFooter>
          <Button variant="destructiveGhost" size="sm" onClick={() => void remove()}><Trash /> Remove</Button>
        </CardFooter>
      ) : null}
      <Dialog open={Boolean(pending)} onOpenChange={(open) => !open && set_pending(null)}>
        <DialogContent size={kind === 'banner' ? 'xl' : 'md'}>
          <DialogHeader>
            <DialogTitle>{kind === 'avatar' ? 'New profile photo' : 'New banner'}</DialogTitle>
            <DialogDescription>This is how it will look after the centre crop. Metadata (EXIF) is removed on upload.</DialogDescription>
          </DialogHeader>
          {pending ? (
            <div className={cn('mx-auto overflow-hidden ring-1 ring-border', kind === 'avatar' ? 'size-48 rounded-xl' : 'aspect-[3/1] w-full rounded-lg')}>
              <img src={pending.preview} alt="Crop preview" className="size-full object-cover" />
            </div>
          ) : null}
          <DialogFooter>
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button loading={busy} onClick={() => void confirm()}><Check /> Use this image</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

interface form_state {
  display_name: string;
  bio: string;
  accent_color: string;
  country_code: string;
  region_code: string;
  favorite_article: string;
  showcase_medals: string[];
}

function form_of(profile: my_profile): form_state {
  return {
    display_name: profile.display_name ?? '',
    bio: profile.bio ?? '',
    accent_color: profile.accent_color ?? 'teal',
    country_code: profile.country_code ?? profile.country?.code ?? '',
    region_code: profile.region_code ?? profile.region?.code ?? '',
    favorite_article: profile.favorite_article ?? '',
    showcase_medals: profile.showcase_medal_ids ?? profile.showcase_medals.map((item) => item.medal_id),
  };
}

/** Only the fields that changed, in the PATCH shape. */
export function build_profile_patch(before: form_state, after: form_state): profile_patch {
  const patch: profile_patch = {};
  // compare trimmed text: the server trims, so stray spaces must not count as unsaved changes
  if (after.display_name.trim() !== before.display_name.trim()) patch.display_name = after.display_name.trim() || null;
  if (after.bio.trim() !== before.bio.trim()) patch.bio = after.bio.trim() || null;
  if (after.accent_color !== before.accent_color) patch.accent_color = after.accent_color;
  if (after.favorite_article.trim() !== before.favorite_article.trim()) patch.favorite_article = after.favorite_article.trim() || null;
  if (after.country_code !== before.country_code || after.region_code !== before.region_code) {
    patch.country_code = after.country_code;
    patch.region_code = after.country_code === 'ES' ? after.region_code || null : null;
  }
  if (after.showcase_medals.join('|') !== before.showcase_medals.join('|')) patch.showcase_medals = after.showcase_medals;
  return patch;
}

function ProfileForm({ profile }: { profile: my_profile }) {
  const initial = useMemo(() => form_of(profile), [profile]);
  const [form, set_form] = useState<form_state>(initial);
  const [errors, set_errors] = useState<{ country_code?: string; region_code?: string; bio?: string }>({});
  const patch_mutation = use_profile_patch();
  useEffect(() => set_form(initial), [initial]);
  const patch = build_profile_patch(initial, form);
  const dirty = Object.keys(patch).length > 0;
  const update = (next: Partial<form_state>): void => set_form((previous) => ({ ...previous, ...next }));

  const toggle_medal = (medal_id: string): void => {
    const has = form.showcase_medals.includes(medal_id);
    if (!has && form.showcase_medals.length >= 6) {
      toast.info('You can pin up to 6 medals');
      return;
    }
    update({ showcase_medals: has ? form.showcase_medals.filter((id) => id !== medal_id) : [...form.showcase_medals, medal_id] });
  };

  const save = (): void => {
    const location = check_location({ country_code: form.country_code, region_code: form.region_code });
    const next_errors = { ...location.errors, ...(form.bio.length > 280 ? { bio: 'Keep it to 280 characters.' } : {}) };
    set_errors(next_errors);
    if (Object.keys(next_errors).length) return;
    patch_mutation.mutate(patch, {
      onSuccess: () => toast.success('Profile saved'),
      onError: (cause) => toast.error(error_message(cause)),
    });
  };

  const pinnable = profile.medals.filter((item) => item.kind !== 'country' && item.kind !== 'region');

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>About you</CardTitle>
          <CardDescription>Shown on your public profile</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <Field>
            <FieldLabel>Display name</FieldLabel>
            <InputRoot>
              <InputField value={form.display_name} maxLength={32} placeholder={profile.nickname} onChange={(event) => update({ display_name: event.target.value })} />
            </InputRoot>
            <FieldHint>Your @{profile.nickname} handle stays the same.</FieldHint>
          </Field>
          <Field hasError={Boolean(errors.bio)}>
            <FieldLabel>Bio</FieldLabel>
            <TextareaRoot>
              <TextareaField value={form.bio} maxLength={280} showCount autoResize placeholder="Your favourite shortcut, your home town, your rival…" onChange={(event) => update({ bio: event.target.value })} />
            </TextareaRoot>
            {errors.bio ? <FieldError>{errors.bio}</FieldError> : null}
          </Field>
          <Field>
            <FieldLabel>Favourite article</FieldLabel>
            <InputRoot>
              <InputField value={form.favorite_article} maxLength={255} placeholder="e.g. Strait of Gibraltar" onChange={(event) => update({ favorite_article: event.target.value })} />
            </InputRoot>
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-foreground">Accent colour</legend>
            {/* Radix radio group: one tab stop, arrow keys move and select. */}
            <RadioGroupPrimitive.Root
              className="flex flex-wrap gap-2"
              aria-label="Accent colour"
              orientation="horizontal"
              value={form.accent_color}
              onValueChange={(value) => update({ accent_color: value })}
            >
              {accent_palette.map((item) => {
                const selected = form.accent_color === item.key;
                return (
                  <RadioGroupPrimitive.Item
                    key={item.key}
                    value={item.key}
                    aria-label={item.label}
                    title={item.label}
                    className={cn('grid size-9 cursor-pointer place-items-center rounded-pill ring-2 ring-offset-2 ring-offset-background transition-[box-shadow] focus-visible:outline-none focus-visible:ring-ring', selected ? 'ring-foreground' : 'ring-transparent')}
                    style={{ backgroundColor: item.hex }}
                  >
                    <RadioGroupPrimitive.Indicator>
                      <Check className="size-4 text-white" />
                    </RadioGroupPrimitive.Indicator>
                  </RadioGroupPrimitive.Item>
                );
              })}
            </RadioGroupPrimitive.Root>
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Where you are from</CardTitle>
          <CardDescription>Your country flag (and, in Spain, your region’s flag) appear in your medals.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <LocationFields
            country_code={form.country_code}
            region_code={form.region_code}
            on_country_change={(code) => update({ country_code: code, region_code: code === 'ES' ? form.region_code : '' })}
            on_region_change={(code) => update({ region_code: code })}
            errors={errors}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Showcase medals</CardTitle>
          <CardDescription>Pin up to 6 medals to the top of your profile ({form.showcase_medals.length}/6).</CardDescription>
        </CardHeader>
        <CardContent>
          {pinnable.length ? (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {pinnable.map((item) => {
                const pinned = form.showcase_medals.includes(item.medal_id);
                return (
                  <li key={item.medal_id}>
                    <button
                      type="button"
                      aria-pressed={pinned}
                      onClick={() => toggle_medal(item.medal_id)}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-sm ring-1 ring-inset transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        pinned ? 'bg-brand/10 ring-brand' : 'bg-card ring-border hover:bg-muted',
                      )}
                    >
                      <MedalIcon medal={item} size={20} />
                      <span className="min-w-0 flex-1 truncate text-foreground">{item.label}</span>
                      {pinned ? <Check className="size-4 text-brand" /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Win races and unlock achievements to earn medals</p>
          )}
        </CardContent>
      </Card>

      {/* the save bar only exists while there is something to save; the toast confirms the save */}
      {dirty || patch_mutation.isPending ? (
        <div className="sticky bottom-4 z-10 flex items-center justify-end gap-3 rounded-lg bg-card/90 p-3 ring-1 ring-border backdrop-blur-sm" role="region" aria-label="Unsaved changes">
          <span className="mr-auto text-sm text-muted-foreground">You have unsaved changes</span>
          <Button variant="ghost" disabled={patch_mutation.isPending} onClick={() => set_form(initial)}>Reset</Button>
          <Button loading={patch_mutation.isPending} onClick={save}>Save profile</Button>
        </div>
      ) : null}
    </>
  );
}

export function SettingsPage() {
  const profile = use_my_profile();
  use_document_title('Settings');
  return (
    <LayoutContainer width="narrow" gap={6}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>Customise your profile</PageHeaderHeading>
          <PageHeaderDescription>Photo, banner, colours and the medals you show off.</PageHeaderDescription>
        </PageHeaderContent>
        {profile.data ? (
          <PageHeaderActions>
            <Button variant="outline" asChild><Link to={`/u/${encodeURIComponent(profile.data.nickname)}`}>View profile</Link></Button>
          </PageHeaderActions>
        ) : null}
      </PageHeader>
      {profile.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : profile.data ? (
        <>
          <ImageCard kind="avatar" profile={profile.data} />
          <ImageCard kind="banner" profile={profile.data} />
          <ProfileForm profile={profile.data} />
          <p className="text-xs text-muted-foreground">Accent preview: <span className="inline-block size-2.5 rounded-pill align-middle" style={{ backgroundColor: accent_hex(profile.data.accent_color) }} /> {profile.data.accent_color}</p>
        </>
      ) : (
        <p className="text-sm text-destructive">{error_message(profile.error)}</p>
      )}
    </LayoutContainer>
  );
}
