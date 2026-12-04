import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="relative w-full overflow-x-auto">
      <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
    </div>
  );
}
export const THead = ({ className, ...p }: React.ComponentProps<"thead">) => (
  <thead className={cn("border-b bg-muted/50 text-xs text-muted-foreground", className)} {...p} />
);
export const TBody = ({ className, ...p }: React.ComponentProps<"tbody">) => (
  <tbody className={cn("divide-y", className)} {...p} />
);
export const TR = ({ className, ...p }: React.ComponentProps<"tr">) => <tr className={cn("hover:bg-muted/30", className)} {...p} />;
export const TH = ({ className, ...p }: React.ComponentProps<"th">) => (
  <th className={cn("px-3 py-2 text-left font-medium whitespace-nowrap", className)} {...p} />
);
export const TD = ({ className, ...p }: React.ComponentProps<"td">) => (
  <td className={cn("px-3 py-2.5 align-middle", className)} {...p} />
);
