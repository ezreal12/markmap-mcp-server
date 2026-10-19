import js from "@eslint/js";
import { rules as prettierRules } from "eslint-config-prettier";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
    {
        files: ["**/*.{js,mjs,cjs,ts}"],
        plugins: { js },
        extends: ["js/recommended"],
        rules: {
            ...prettierRules
        },
        languageOptions: { globals: globals.browser }
    },
    tseslint.configs.recommended,
    {
        // Browser runtime shipped inside the generated HTML; not part of the TS build.
        files: ["src/markmap/enhance/assets/**/*.js"],
        rules: { "@typescript-eslint/ban-ts-comment": "off" }
    },
    {
        files: ["**/*.ts"],
        rules: {
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/no-unused-vars": [
                "warn",
                {
                    argsIgnorePattern: "^_",
                    varsIgnorePattern: "^_",
                    ignoreRestSiblings: true
                }
            ]
        }
    }
]);
