import * as React from "react";
import { DayPicker, getDefaultClassNames } from "react-day-picker";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

function Calendar({ className, classNames, showOutsideDays = true, ...props }: React.ComponentProps<typeof DayPicker>) {
  const d = getDefaultClassNames();
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      weekStartsOn={1}
      className={cn("p-1", className)}
      classNames={{
        root: cn(d.root, "w-fit"),
        months: "relative flex flex-col gap-4",
        month: "flex flex-col gap-3",
        month_caption: "flex h-8 items-center justify-center",
        caption_label: "text-sm font-bold",
        nav: "absolute inset-x-0 top-0 flex items-center justify-between",
        button_previous: cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "z-10"),
        button_next: cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "z-10"),
        month_grid: "border-collapse",
        weekdays: "flex",
        weekday: "w-9 text-center text-2xs font-semibold text-muted-foreground",
        week: "mt-1 flex",
        day: "size-9 p-0 text-center text-sm",
        day_button: "size-9 rounded-md outline-none transition-colors duration-micro hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-primary aria-selected:text-primary-foreground",
        today: "font-bold underline underline-offset-4",
        outside: "text-subtle",
        disabled: "opacity-40",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, ...rest }) => (orientation === "left" ? <ChevronLeft className="size-4" {...rest} /> : <ChevronRight className="size-4" {...rest} />),
      }}
      {...props}
    />
  );
}

export { Calendar };
