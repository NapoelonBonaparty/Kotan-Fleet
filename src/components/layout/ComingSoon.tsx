import type { LucideIcon } from "lucide-react";

import { PageContainer } from "@/components/layout/PageContainer";
import { Card, CardContent } from "@/components/ui/card";

interface ComingSoonProps {
  title: string;
  description: string;
  icon: LucideIcon;
}

/** Placeholder consistente para módulos que se construirán en la siguiente etapa. */
export function ComingSoon({ title, description, icon: Icon }: ComingSoonProps) {
  return (
    <PageContainer title={title} description={description}>
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Icon className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">Próximamente</p>
          <p className="max-w-sm text-sm text-muted-foreground">Este módulo se construye en la siguiente etapa del proyecto.</p>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
