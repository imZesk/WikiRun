import { Alert, AlertContent, AlertDescription, AlertIcon, AlertTitle } from '@/components/ui/alert';
import { error_message } from '../../api/api_client';

/** A failed load, said plainly, so it never passes for an empty list. */
export function LoadError({ title, error }: { title: string; error: unknown }) {
  return (
    <Alert variant="destructive">
      <AlertIcon />
      <AlertContent>
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{error_message(error)}</AlertDescription>
      </AlertContent>
    </Alert>
  );
}
