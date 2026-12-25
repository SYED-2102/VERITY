import React from "react";
import mark from "../mark.svg";

export const PRODUCT_NAME = "VeriSpoke";

export default function Brand() {
  return (
    <span className="brand">
      <img src={mark} width="36" height="33" alt="" />
      {PRODUCT_NAME}
    </span>
  );
}
