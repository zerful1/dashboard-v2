import { Fragment } from "react";

/** A training day's name, free to go on to the next line after a slash: "Shoulders/Arms" broke in the middle of "Arms". */
export const DayName = ({ name }: { name: string }) =>
  name.split("/").map((part, i) => (
    <Fragment key={i}>
      {i > 0 && "/"}
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
