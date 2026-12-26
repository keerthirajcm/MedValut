import type { SchemaOptions } from "mongoose";

export const baseSchemaOptions: SchemaOptions = {
  timestamps: true,
  versionKey: false,
  toJSON: {
    virtuals: true,
    transform: (_doc, ret: Record<string, unknown>) => {
      const rawId = ret._id;

      if (rawId) {
        ret.id = String(rawId);
      }

      delete ret._id;
      return ret;
    }
  }
};
