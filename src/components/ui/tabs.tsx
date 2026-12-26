import * as React from 'react';
import { Tabs as TabsPrimitive } from 'radix-ui';

/* Unstyled on purpose: each showcase draws its own tab strip. */

function Tabs(props: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" {...props} />;
}

function TabsList(props: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" {...props} />;
}

function TabsTrigger(props: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      // Radix focuses the tab from script, which browsers ring as if it were a
      // keyboard move. Focus it first, quietly, so a click draws no ring.
      onMouseDown={(e) => e.currentTarget.focus({ focusVisible: false } as FocusOptions)}
      {...props}
    />
  );
}

function TabsContent(props: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" {...props} />;
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
