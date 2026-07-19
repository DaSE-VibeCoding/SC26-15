import type { Dispatch, SetStateAction } from "react";
import { PROFILE_FIELDS, type ProfileFormState } from "@/lib/profile-types";

type Props = {
  value: ProfileFormState;
  onChange: Dispatch<SetStateAction<ProfileFormState>>;
  onSubmit: () => void;
  onReset: () => void;
  isSubmitting?: boolean;
};

export function ProfileForm({ value, onChange, onSubmit, onReset, isSubmitting = false }: Props) {
  const coreFields = PROFILE_FIELDS.filter((field) => field.required);
  const preferenceFields = PROFILE_FIELDS.filter((field) => !field.required);

  return (
    <div className="form-stack">
      <section className="form-group">
        <div className="form-group-head">
          <h4>基础数据</h4>
          <span>必填</span>
        </div>
        <div className="form-grid">
          {coreFields.map((field) => (
            <label key={field.key} className="field">
              <span>
                {field.label}
                <em>必填</em>
              </span>
              {field.type === "select" ? (
                <select
                  value={String(value[field.key])}
                  onChange={(event) =>
                    onChange((current) => ({
                      ...current,
                      [field.key]: event.target.value
                    }))
                  }
                >
                  {field.options?.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={field.type}
                  value={String(value[field.key])}
                  placeholder={field.placeholder}
                  onChange={(event) =>
                    onChange((current) => ({
                      ...current,
                      [field.key]: field.type === "number" ? Number(event.target.value) : event.target.value
                    }))
                  }
                />
              )}
              <small>{field.help}</small>
            </label>
          ))}
        </div>
      </section>

      <section className="form-group">
        <div className="form-group-head">
          <h4>个性化偏好</h4>
          <span>选填</span>
        </div>
        <div className="form-grid">
          {preferenceFields.map((field) => (
            <label key={field.key} className={`field ${field.key === "meal_style" ? "span-two" : ""}`}>
            <span>
              {field.label}
              <em>选填</em>
            </span>
            {field.type === "select" ? (
              <select
                value={String(value[field.key])}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    [field.key]: event.target.value
                  }))
                }
              >
                {field.options?.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={field.type}
                value={String(value[field.key])}
                placeholder={field.placeholder}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    [field.key]: field.type === "number" ? Number(event.target.value) : event.target.value
                  }))
                }
              />
            )}
            <small>{field.help}</small>
          </label>
        ))}
        </div>
      </section>

      <div className="form-actions">
        <button type="button" className="primary-mini" onClick={onSubmit} disabled={isSubmitting}>
          {isSubmitting ? "生成中..." : "确认建档并生成计划"}
        </button>
        <button type="button" className="secondary-mini" onClick={onReset} disabled={isSubmitting}>
          重置
        </button>
      </div>
    </div>
  );
}
