import vows from "vows";
import assert from "assert";
import _parse from "../src/parse.js";
import Parser from "../src/parsers/ltx.js";
import TreeParser from "../src/Parser.js";

/* globals Buffer */

function parse(s) {
  return _parse(s, { Parser: Parser });
}
vows
  .describe(`parse with ${Parser.name} parser`)
  .addBatch({
    "DOM parsing": {
      "simple document": () => {
        const el = parse("<root/>");
        assert.strictEqual(el.name, "root");
        assert.strictEqual(0, el.children.length);
      },
      "text with commas": () => {
        const el = parse("<body>sa'sa'1'sasa</body>");
        assert.strictEqual("sa'sa'1'sasa", el.getText());
      },
      "text with entities": () => {
        const el = parse("<body>&lt;&gt;&amp;&quot;&apos;</body>");
        assert.strictEqual("<>&\"'", el.getText());
      },
      "attribute with entities": () => {
        const el = parse("<body title='&lt;&gt;&amp;&quot;&apos;'/>");
        assert.strictEqual("<>&\"'", el.attrs.title);
      },
      "erroneous document raises error": () => {
        assert.throws(() => {
          parse("<root></toor>");
        });
      },
      "incomplete document raises error": () => {
        assert.throws(() => {
          parse("<root>");
        });
      },
      "namespace declaration": () => {
        const el = parse("<root xmlns='https://github.com/astro/ltx'/>");
        assert.strictEqual(el.name, "root");
        assert.strictEqual(el.attrs.xmlns, "https://github.com/astro/ltx");
        assert.ok(el.is("root", "https://github.com/astro/ltx"));
      },
      "namespace declaration with prefix": () => {
        const el = parse("<x:root xmlns:x='https://github.com/astro/ltx'/>");
        assert.strictEqual(el.name, "x:root");
        assert.strictEqual(el.getName(), "root");
        assert.ok(el.is("root", "https://github.com/astro/ltx"));
      },
      buffer: () => {
        const buf = Buffer.from("<root/>");
        const el = parse(buf);
        assert.strictEqual(el.name, "root");
        assert.strictEqual(0, el.children.length);
      },
      "utf-8 text": () => {
        const el = parse(
          '<?xml version="1.0" encoding="utf-8"?><text>Möwe</text>',
        );
        assert.strictEqual(el.name, "text");
        assert.strictEqual(el.getText(), "Möwe");
      },
      "iso8859-1 text": () => {
        if (Parser.name === "SaxLibxmljs") return;
        const el = parse(
          '<?xml version="1.0" encoding="iso-8859-1"?><text>M\u00F6we</text>',
        );
        assert.strictEqual(el.name, "text");
        assert.strictEqual(el.getText(), "Möwe");
      },
    },
    "SAX parsing": {
      "XMPP stream": () => {
        const parser = new Parser();
        const events = [];
        parser.on("startElement", (name, attrs) => {
          events.push({ start: name, attrs: attrs });
        });
        parser.on("endElement", (name) => {
          events.push({ end: name });
        });
        parser.on("text", (s) => {
          events.push({ text: s });
        });
        parser.write(
          "<?xml version='1.0'?><stream:stream xmlns='jabber:client'",
        );
        parser.write(
          " xmlns:stream='http://etherx.jabber.org/streams' id='5568",
        );
        assert.strictEqual(events.length, 0);
        parser.write(
          "90365' from='jabber.ccc.de' version='1.0' xml:lang='en'><",
        );
        assert.strictEqual(events.length, 1);
        testStanza(events[0], {
          name: "stream:stream",
          attrs: {
            xmlns: "jabber:client",
            "xmlns:stream": "http://etherx.jabber.org/streams",
            id: "556890365",
            from: "jabber.ccc.de",
            version: "1.0",
            "xml:lang": "en",
          },
        });
        parser.write(
          "stream:features><starttls xmlns='urn:ietf:params:xml:ns:x",
        );
        assert.strictEqual(events.length, 2);
        testStanza(events[1], { name: "stream:features", attrs: {} });
        parser.write(
          "mpp-tls'/><mechanisms xmlns='urn:ietf:params:xml:ns:xmpp-",
        );
        assert.strictEqual(events.length, 4);
        testStanza(events[2], {
          name: "starttls",
          attrs: {
            xmlns: "urn:ietf:params:xml:ns:xmpp-tls",
          },
        });
        assert.strictEqual(events[3].end, "starttls");
        parser.write(
          "sasl'><mechanism>PLAIN</mechanism><mechanism>DIGEST-MD5</",
        );
        assert.ok(events.length >= 9);
        parser.write(
          "mechanism><mechanism>SCRAM-SHA-1</mechanism></mechanisms>",
        );
        assert.strictEqual(events.length, 15);
        parser.write(
          "<register xmlns='http://jabber.org/features/iq-register'/",
        );
        assert.strictEqual(events.length, 15);
        parser.write("></stream:features>");
        assert.strictEqual(events.length, 18);
      },
      "bug: partial attrs": () => {
        const parser = new Parser();
        const events = [];
        parser.on("startElement", (name, attrs) => {
          events.push({ start: name, attrs: attrs });
        });
        parser.on("endElement", (name) => {
          events.push({ end: name });
        });
        parser.on("text", (s) => {
          events.push({ text: s });
        });
        parser.write("<");
        parser.write("stream:features");
        // otherwise libxmljs complains stream is not a defined NS
        parser.write(' xmlns:stream="http://etherx.jabber.org/streams"');
        parser.write(">");
        parser.write("<");
        parser.write("mechanisms");
        parser.write(" ");
        parser.write("xmlns");
        parser.write('="');
        parser.write("urn:ietf:params:xml:ns:xmpp-sasl");
        parser.write('"');
        parser.write(">");
        assert.strictEqual(events.length, 2);
        testStanza(events[0], {
          name: "stream:features",
          attrs: {
            "xmlns:stream": "http://etherx.jabber.org/streams",
          },
        });
        testStanza(events[1], {
          name: "mechanisms",
          attrs: {
            xmlns: "urn:ietf:params:xml:ns:xmpp-sasl",
          },
        });
      },
      "bug: elements in comments": () => {
        const parser = new Parser();
        const events = [];
        parser.on("startElement", (name, attrs) => {
          events.push({ start: name, attrs: attrs });
        });
        parser.on("endElement", (name) => {
          events.push({ end: name });
        });
        parser.on("comment", (s) => {
          events.push({ comment: s });
        });
        parser.write(
          "<?xml version='1.0'?><!-- <foo></foo><bar></bar> --><root></root>",
        );
        assert.deepStrictEqual(events, [
          { start: "root", attrs: {} },
          { end: "root" },
        ]);
      },
      "chunked input is independent of split points": () => {
        const documents = [
          "<root>hello<!-- comment -->world</root>",
          "<root>a<!--c-->b<!--d-->e</root>",
          "<root>a<?pi data?>b</root>",
          "<?xml version='1.0'?><root>x</root>",
          "<root><!-- <foo></foo><bar></bar> --><x/>tail</root>",
          "<root>pre<![CDATA[cd]]>post</root>",
          "<root>a<b/>c<d/>e</root>",
          "<r xmlns:x='urn:x'><x:a p='1'/>t<!--c-->u</r>",
        ];

        for (const document of documents) {
          const expected = saxEvents([document]);

          // Every possible single split point, including terminator marker
          // sequences split across the two writes.
          for (let i = 0; i <= document.length; i++) {
            assert.deepStrictEqual(
              saxEvents([document.slice(0, i), document.slice(i)]),
              expected,
              `split at ${i} of ${JSON.stringify(document)}`,
            );
          }

          // One character per chunk.
          assert.deepStrictEqual(
            saxEvents([...document]),
            expected,
            `per-character chunks of ${JSON.stringify(document)}`,
          );
        }
      },
      "content after a comment or instruction is delivered": () => {
        const parser = new Parser();
        const events = [];
        parser.on("startElement", (name) => events.push(["start", name]));
        parser.on("endElement", (name) => events.push(["end", name]));
        parser.on("text", (s) => events.push(["text", s]));

        parser.write("<r>a<!-- c -->b<?p?>c<![CDATA[d]]>e</r>");

        assert.deepStrictEqual(events, [
          ["start", "r"],
          ["text", "a"],
          ["text", "b"],
          ["text", "c"],
          ["text", "d"],
          ["text", "e"],
          ["end", "r"],
        ]);
      },
      "mixed text survives chunked comments and instructions": () => {
        const document =
          "<message type='chat'><body>hello<!-- note --> world" +
          "<?pi?>!</body></message>";

        const whole = treeFor([document]);
        assert.strictEqual(whole.getChildText("body"), "hello world!", "whole");

        for (let i = 0; i <= document.length; i++) {
          assert.strictEqual(
            treeFor([document.slice(0, i), document.slice(i)]).toString(),
            whole.toString(),
            `split at ${i}`,
          );
        }
      },
    },
  })
  .run();

function treeFor(chunks) {
  const parser = new TreeParser();
  let tree = null;
  let error = null;
  parser.on("tree", (t) => {
    tree = t;
  });
  parser.on("error", (e) => {
    error = e;
  });
  for (const chunk of chunks) {
    parser.write(chunk);
  }
  parser.end();
  if (error) {
    throw error;
  }
  return tree;
}

function saxEvents(chunks) {
  const parser = new Parser();
  const events = [];
  parser.on("startElement", (name, attrs) => {
    events.push(["start", name, attrs]);
  });
  parser.on("endElement", (name, selfClosing) => {
    events.push(["end", name, selfClosing]);
  });
  parser.on("text", (s) => {
    events.push(["text", s]);
  });
  for (const chunk of chunks) {
    parser.write(chunk);
  }
  return events;
}

function testStanza(data, stanza) {
  assert.strictEqual(data.start, stanza.name);
  assert.strictEqual(
    Object.keys(data.attrs).length,
    Object.keys(stanza.attrs).length,
  );
  for (const k in stanza.attrs) {
    assert.strictEqual(data.attrs[k], stanza.attrs[k]);
  }
}
