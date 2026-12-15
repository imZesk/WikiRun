import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { EmptyState, EmptyStateActions, EmptyStateDescription, EmptyStateTitle } from '@/components/ui/empty-state';
import { LayoutContainer } from '@/components/ui/layout';
import { use_document_title } from '../hooks/use_document_title';

export function NotFoundPage() {
  use_document_title('Not found');
  return (
    <LayoutContainer width="narrow" center>
      <EmptyState>
        <EmptyStateTitle><h1>This page has no article</h1></EmptyStateTitle>
        <EmptyStateDescription>The link you followed leads nowhere. Try today’s race instead</EmptyStateDescription>
        <EmptyStateActions>
          <Button asChild><Link to="/">Go home</Link></Button>
        </EmptyStateActions>
      </EmptyState>
    </LayoutContainer>
  );
}
