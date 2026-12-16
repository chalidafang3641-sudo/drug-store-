import { d1 } from './d1.js';

export function isD1() {
  return true;
}

export const useD1 = true;

export const pool = {
  query(sql, values) {
    return d1.query(sql, values);
  },
  async connect() {
    const query = this.query.bind(this);
    return { query, release() {} };
  },
  async end() {}
};
