import { sha, describe } from "~build/git";
import * as borogove from "borogove";

export const About = () => {
	return (
		<section>
			<h1>About</h1>
			<p>
				This is AGPLv3 licensed software, version{" "}
				<a href={`https://git.singpolyma.net/snikket-react/tree/${sha}`}>
					{describe}
				</a>
				. Based on{" "}
				<a href="https://borogove.dev">Borogove {borogove.VERSION}</a>
			</p>
		</section>
	);
};
