import { model, Schema } from "mongoose";

export interface CounterDocument {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<CounterDocument>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 }
  },
  { versionKey: false }
);

export const CounterModel = model<CounterDocument>("Counter", counterSchema);

export async function nextSequence(name: string): Promise<number> {
  const counter = await CounterModel.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
  ).exec();

  if (!counter) {
    throw new Error(`Unable to generate sequence for "${name}".`);
  }

  return counter.seq;
}
