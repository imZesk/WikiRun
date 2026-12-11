// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import * as React from "react"
import { Check } from "koala-icons"

import { AvatarRoot, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel, FieldHint, FieldRow } from "@/components/ui/field"
import { Form, FormSection, FormActions } from "@/components/ui/form"
import {
  InputRoot,
  InputField,
  InputPrefixLabel,
} from "@/components/ui/input"
import {
  TextareaRoot,
  TextareaField,
  TextareaFooter,
  TextareaCount,
} from "@/components/ui/textarea"
import { useControlSize, useDensity, type Density } from "@/lib/density"
import { tv } from "@/lib/tv"

export const settingsFormVariants = tv({
  slots: {
    root: "flex w-full max-w-lg flex-col rounded-2xl text-card-foreground shadow-xs ring-1 ring-edge",
    header: "flex flex-col gap-1.5 border-b border-border",
    title: "font-semibold tracking-tight text-foreground text-balance",
    description: "text-sm text-pretty text-muted-foreground",
    body: "",
    photoRow: "flex items-center gap-4",
    photoBody: "min-w-0",
    photoActions: "flex flex-wrap items-center gap-2",
    photoHint: "mt-1 text-xs text-muted-foreground",
    footer: "",
    saved: "mr-auto flex items-center gap-1.5 text-sm font-medium text-success",
  },
  variants: {
    density: {
      compact: { header: "px-4 py-4", body: "px-4 py-4", footer: "px-4 py-3", title: "text-base" },
      comfortable: { header: "px-6 py-6", body: "px-6 py-6", footer: "px-6 py-4", title: "text-lg" },
    },
  },
  defaultVariants: {
    density: "compact",
  },
})

const BIO_MAX = 160

export interface SettingsFormData {
  firstName: string
  lastName: string
  username: string
  email: string
  bio: string
}

export interface SettingsFormProps
  extends Omit<React.ComponentProps<"form">, "onSubmit" | "title" | "defaultValue"> {
  title?: React.ReactNode
  description?: React.ReactNode
  density?: Density
  defaultValues?: Partial<SettingsFormData>
  avatarSrc?: string
  usernamePrefix?: string
  onPhotoChange?: (file: File) => void
  onPhotoRemove?: () => void
  photoAccept?: string
  onSave?: (data: SettingsFormData) => void | Promise<void>
  onCancel?: () => void
}

export function SettingsForm({
  title = "Profile",
  description = "This information will be displayed publicly on your profile.",
  defaultValues,
  avatarSrc,
  usernamePrefix = "koalaui.com/",
  density,
  onSave,
  onCancel,
  onPhotoChange,
  onPhotoRemove,
  photoAccept = "image/jpeg,image/gif,image/png",
  className,
  ...props
}: SettingsFormProps) {
  const resolvedDensity = useDensity(density)
  const slots = settingsFormVariants({ density: resolvedDensity })
  const controlSize = useControlSize(undefined, resolvedDensity)
  const [data, setData] = React.useState<SettingsFormData>({
    firstName: defaultValues?.firstName ?? "",
    lastName: defaultValues?.lastName ?? "",
    username: defaultValues?.username ?? "",
    email: defaultValues?.email ?? "",
    bio: defaultValues?.bio ?? "",
  })
  const [status, setStatus] = React.useState<"idle" | "loading" | "saved">("idle")

  const [photo, setPhoto] = React.useState<string | undefined>(avatarSrc)
  const [prevAvatarSrc, setPrevAvatarSrc] = React.useState(avatarSrc)
  if (prevAvatarSrc !== avatarSrc) {
    setPrevAvatarSrc(avatarSrc)
    setPhoto(avatarSrc)
  }
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (!photo?.startsWith("blob:")) return
    return () => URL.revokeObjectURL(photo)
  }, [photo])

  function handlePhotoPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    setPhoto(URL.createObjectURL(file))
    onPhotoChange?.(file)
  }

  function handlePhotoRemove() {
    setPhoto(undefined)
    onPhotoRemove?.()
  }

  const canChangePhoto = onPhotoChange != null
  const canRemovePhoto = onPhotoRemove != null && photo != null

  function update<K extends keyof SettingsFormData>(key: K, value: SettingsFormData[K]) {
    setData((prev) => ({ ...prev, [key]: value }))
    setStatus((prev) => (prev === "saved" ? "idle" : prev))
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setStatus("loading")
    try {
      await Promise.resolve(onSave?.(data))
    } catch (error) {
      setStatus("idle")
      throw error
    }
    setStatus("saved")
  }

  const initials =
    `${data.firstName.charAt(0)}${data.lastName.charAt(0)}`.toUpperCase() || "?"

  return (
    <Form
      layout="plain"
      size={controlSize}
      onSubmit={handleSubmit}
      className={slots.root({ className })}
      {...props}
    >
      {(title != null || description != null) && (
        <div className={slots.header()}>
          {title != null && <h3 className={slots.title()}>{title}</h3>}
          {description != null && <p className={slots.description()}>{description}</p>}
        </div>
      )}

      <FormSection density={resolvedDensity} className={slots.body()}>
        <div className={slots.photoRow()}>
          <AvatarRoot size="xl">
            {photo && <AvatarImage src={photo} alt="Your avatar" />}
            <AvatarFallback>{initials}</AvatarFallback>
          </AvatarRoot>
          {(canChangePhoto || canRemovePhoto) && (
            <div className={slots.photoBody()}>
              <div className={slots.photoActions()}>
                {canChangePhoto && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={photoAccept}
                      className="sr-only"
                      tabIndex={-1}
                      aria-hidden
                      onChange={handlePhotoPick}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Change photo
                    </Button>
                  </>
                )}
                {canRemovePhoto && (
                  <Button type="button" variant="ghost" size="sm" onClick={handlePhotoRemove}>
                    Remove
                  </Button>
                )}
              </div>
              {canChangePhoto && <p className={slots.photoHint()}>JPG, GIF or PNG. 2MB max.</p>}
            </div>
          )}
        </div>

        <FieldRow>
          <Field>
            <FieldLabel required>First name</FieldLabel>
            <InputRoot>
              <InputField
                autoComplete="given-name"
                placeholder="Jane"
                value={data.firstName}
                onChange={(event) => update("firstName", event.target.value)}
              />
            </InputRoot>
          </Field>
          <Field>
            <FieldLabel required>Last name</FieldLabel>
            <InputRoot>
              <InputField
                autoComplete="family-name"
                placeholder="Cooper"
                value={data.lastName}
                onChange={(event) => update("lastName", event.target.value)}
              />
            </InputRoot>
          </Field>
        </FieldRow>

        <Field>
          <FieldLabel required>Username</FieldLabel>
          <InputRoot>
            <InputPrefixLabel>{usernamePrefix}</InputPrefixLabel>
            <InputField
              autoComplete="username"
              placeholder="janecooper"
              value={data.username}
              onChange={(event) => update("username", event.target.value)}
            />
          </InputRoot>
        </Field>

        <Field>
          <FieldLabel required>Email</FieldLabel>
          <InputRoot>
            <InputField
              type="email"
              autoComplete="email"
              placeholder="jane@company.com"
              value={data.email}
              onChange={(event) => update("email", event.target.value)}
            />
          </InputRoot>
          <FieldHint>Used for sign-in and notifications.</FieldHint>
        </Field>

        <Field>
          <FieldLabel>Bio</FieldLabel>
          <TextareaRoot resize="none">
            <TextareaField
              autoResize
              placeholder="A short description about yourself…"
              maxLength={BIO_MAX}
              value={data.bio}
              onChange={(event) => update("bio", event.target.value)}
            />
            <TextareaFooter>
              <FieldHint>Brief, appears under your name.</FieldHint>
              <TextareaCount current={data.bio.length} max={BIO_MAX} />
            </TextareaFooter>
          </TextareaRoot>
        </Field>
      </FormSection>

      <FormActions bordered className={slots.footer()}>
        {status === "saved" && (
          <span className={slots.saved()} role="status">
            <Check weight="bold" className="size-4" />
            All changes saved
          </span>
        )}
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={status === "loading"}>
          Save changes
        </Button>
      </FormActions>
    </Form>
  )
}
