import { createToastStore, type ToastInput, type ToastStore } from "./toast-store";

type Options = Omit<ToastInput, "title" | "tone">;
type Message<T> = string | ((value: T) => string);

const resolve = <T>(message: Message<T>, value: T) =>
  typeof message === "function" ? message(value) : message;

export function createToastApi(store: ToastStore) {
  const toast = (title: string, options?: Options) => store.show({ ...options, title });

  return Object.assign(toast, {
    store,
    success: (title: string, options?: Options) =>
      store.show({ ...options, title, tone: "success" }),
    error: (title: string, options?: Options) => store.show({ ...options, title, tone: "error" }),
    dismiss: (id?: string) => store.dismiss(id),

    /** One toast that follows a promise: loading, then success or error, under the same id. */
    async promise<T>(
      promise: Promise<T>,
      messages: { loading: string; success: Message<T>; error: Message<unknown> },
    ): Promise<T> {
      const id = store.show({ title: messages.loading, tone: "loading" });
      try {
        const value = await promise;
        store.show({ id, title: resolve(messages.success, value), tone: "success" });
        return value;
      } catch (error) {
        store.show({ id, title: resolve(messages.error, error), tone: "error" });
        throw error;
      }
    },
  });
}

export const toast = createToastApi(createToastStore({ limit: 3 }));
