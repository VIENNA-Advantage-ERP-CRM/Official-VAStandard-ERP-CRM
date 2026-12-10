/**
 * Browser-culture amount formatter for dashboard KPI widgets
 * (Customer Master, Service Contract and Sales Order windows).
 *
 * VIS.Util.BrowserCultureFormatter.formatCompactAmount(value, isoCode, precision)
 *   Formats the *magnitude* of a currency amount into a compact string in the
 *   BROWSER culture (window.navigator.language) - see QueryRules.md, "Date, Time and
 *   Amount Format - Browser Culture" and "Compact Amount and Window Zoom".
 *
 *   The compact unit (K / M / B, Mrd., Lakh / Crore, 万 / 億 ...), the digits, the decimal
 *   mark and the grouping all come from the browser culture through
 *   Intl.NumberFormat({ notation: 'compact' }). They are NOT chosen from the currency:
 *     • en-US   2,500,000 -> 2.5M        • en-IN   2,50,000 -> 2.5L, 5,00,00,000 -> 5Cr
 *     • de-DE   2,500,000 -> 2,5 Mio.    • ja-JP   250,000,000 -> 2.5億
 *   The fraction (and any sub-thousand amount) is kept to the currency precision.
 *   The returned string is always non-negative - callers prepend their own sign and
 *   currency symbol so each widget keeps its own composition.
 *
 * VIS.Util.BrowserCultureFormatter.formatFullAmount(value, isoCode, precision)
 *   The FULL (non-compact) amount in the browser culture, for the hover tooltip of a
 *   compact amount.
 *
 * This is a separate file from CurrencyFormat.js (which is left unchanged and keeps
 * the base-currency K / L / Cr / M / B scale for the other windows).
 */
; VIS = window.VIS || {};

; (function (VIS) {

    VIS.Util = VIS.Util || {};

    /* One formatter per (culture, precision) - a dashboard formats many values. */
    var formatterCache = {};

    function browserLocale() {
        try { return window.navigator.language || undefined; } catch (e) { return undefined; }
    }

    function compactFormatter(locale, precision) {
        var key = (locale || '') + '|' + precision;
        if (!formatterCache[key]) {
            formatterCache[key] = new Intl.NumberFormat(locale, {
                notation: 'compact',
                compactDisplay: 'short',
                /* Compact notation defaults to "min2" grouping, which leaves 4-digit
                   numbers ungrouped in some cultures (de-DE "5268,70" vs the full amount's
                   "5.268,70"). 'always' keeps the grouping identical to the full amount. */
                useGrouping: 'always',
                minimumFractionDigits: precision,
                maximumFractionDigits: precision
            });
        }
        return formatterCache[key];
    }

    function normalisePrecision(precision) {
        if (precision === undefined || precision === null) {
            precision = VIS.Env.getCtx().getStdPrecision();
        }
        return Math.max(0, Math.min(20, Math.round(Number(precision)) || 0));
    }

    /* VAI154: phone numbers. A number that starts with a country code (+49... or 0049...) is written with the Phone
       Format (C_Country.ExpressionPhone) of the country with that ISD code (0 = digit, 9 = optional digit, _ or space =
       space). A number without one takes the format of the given ISO country, else of the country that uses the currency
       of the accounting schema. Without a format, or without an answer from the server, the number stays as it is. */
    var telFormats = null, telFallback = null, telWaiters = [], telState = 0;   // 0 not asked, 1 loading, 2 ready, 3 failed
    function telDigits(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }
    /** The country format whose ISD code starts the digits (the longest code wins). */
    function telCountry(digits) {
        var best = null;
        for (var i = 0; telFormats && i < telFormats.length; i++) {
            var c = telFormats[i];
            if (digits.indexOf(c.code) === 0 && (!best || c.code.length > best.code.length)) best = c;
        }
        return best;
    }
    /** Writes the digits with the mask (0 digit, 9 optional digit, _ or space = space, other characters literal). */
    function telApply(mask, digits) {
        var out = '', p = 0;
        for (var i = 0; i < mask.length && p < digits.length; i++) {
            var ch = mask.charAt(i);
            if (ch === '0') out += digits.charAt(p++);
            else if (ch === '9') out += digits.charAt(p++);
            else if (ch === '_' || ch === ' ') out += ' ';
            else out += ch;
        }
        if (p < digits.length) out += digits.substr(p);   // more digits than the format has: they are kept
        return out.replace(/\s+$/, '');
    }

    var BrowserCultureFormatter = {

        /** VAI154: the number in the phone format of its country; countryIso (optional) = country of the record. */
        formatPhone: function (value, countryIso) {
            var s = String(value == null ? '' : value).trim();
            if (!s || !telFormats) return s;
            var intl = s.charAt(0) === '+' || s.indexOf('00') === 0;
            if (!intl) {
                var own = null, iso = String(countryIso || '').toUpperCase();
                for (var i = 0; iso && !own && i < telFormats.length; i++) {
                    if (String(telFormats[i].iso || '').toUpperCase() === iso) own = telFormats[i];
                }
                own = own || telFallback;
                if (own && /^[0-9\s().\/-]+$/.test(s)) { var nat = telDigits(s); return nat ? telApply(own.mask, nat) : s; }
                return s;
            }
            var digits = telDigits(s.charAt(0) === '+' ? s : s.substr(2));
            var c = telCountry(digits);
            if (!c) return s;
            var rest = digits.substr(c.code.length);
            return rest ? '+' + c.code + ' ' + telApply(c.mask, rest) : s;
        },

        /** VAI154: loads the phone formats once, then runs the callback (also when they cannot be loaded). */
        phoneWhenReady: function (cb) {
            if (telState === 2 || telState === 3) { try { cb(); } catch (e) { } return; }
            telWaiters.push(cb);
            if (telState === 1) return;
            telState = 1;
            var done = function (ok) {
                telState = ok ? 2 : 3;
                var w = telWaiters; telWaiters = [];
                for (var i = 0; i < w.length; i++) { try { w[i](); } catch (e) { } }
            };
            try {
                jQuery.ajax({
                    url: VIS.Application.contextUrl + 'VAS/VAS_105_AccountRightPanel/GetPhoneFormats',
                    type: 'POST', dataType: 'json',
                    success: function (raw) {
                        try {
                            var d = raw;
                            if (typeof d === 'string') d = JSON.parse(d);
                            var rows = (d && d.formats) ? d.formats : [];
                            telFallback = (d && d.fallback && d.fallback.mask) ? { mask: String(d.fallback.mask), iso: d.fallback.iso } : null;
                            var list = [];
                            for (var i = 0; i < rows.length; i++) {
                                var code = telDigits(rows[i].isd);
                                if (code && rows[i].mask) list.push({ code: code, mask: String(rows[i].mask), iso: rows[i].iso });
                            }
                            telFormats = list;
                            done(true);
                        } catch (e) { done(false); }
                    },
                    error: function () { done(false); }
                });
            } catch (e) { done(false); }
        },

        /* Retained for callers that still ask; the compact scale does not depend on the currency. */
        usesIndianNumbering: function (isoCode) {
            return ['INR', 'PKR', 'BDT', 'NPR', 'BTN', 'LKR'].indexOf(String(isoCode || '').toUpperCase()) >= 0;
        },

        /**
         * The FULL (non-compact) amount in the browser culture, with the currency sign placed
         * per the culture and the decimals kept to the currency precision - e.g. en-US
         * "$1,125,430,000.00", de-DE "1.125.430.000,00 $". The value keeps its sign; with no
         * valid ISO code only the number is returned.
         */
        formatFullAmount: function (value, isoCode, precision) {
            precision = normalisePrecision(precision);
            var num = Number(value) || 0;
            var locale = browserLocale();
            var iso = String(isoCode || '').trim().toUpperCase();
            var opts = { minimumFractionDigits: precision, maximumFractionDigits: precision };
            try {
                if (/^[A-Z]{3}$/.test(iso)) {
                    opts.style = 'currency';
                    opts.currency = iso;
                }
                return num.toLocaleString(locale, opts);
            } catch (e) {
                delete opts.style; delete opts.currency;
                return num.toLocaleString(locale, opts);
            }
        },

        /** Compact magnitude (non-negative) in the browser culture. */
        formatCompactAmount: function (value, isoCode, precision) {
            precision = normalisePrecision(precision);
            var absVal = Math.abs(Number(value) || 0);
            var locale = browserLocale();

            try {
                return compactFormatter(locale, precision).format(absVal);
            } catch (e) {
                /* Browser without compact notation: full number in the browser culture. */
                return absVal.toLocaleString(locale, { minimumFractionDigits: precision, maximumFractionDigits: precision });
            }
        }
    };

    VIS.Util.BrowserCultureFormatter = BrowserCultureFormatter;

})(VIS);
