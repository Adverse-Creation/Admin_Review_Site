import mongoose from "mongoose";
const { Schema, model } = mongoose;
// Holds the password once it is changed from the admin panel.
export const Admin = model(
  "Admin",
  new Schema({ _id: String, passwordHash: String, envKey: String }),
);
