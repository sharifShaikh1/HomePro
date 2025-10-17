import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import { User } from "@/models/user.model";
import { adminAuth } from "@/lib/firebaseAdmin";

export async function POST(req: NextRequest) {
  try {
    const { idToken } = await req.json();
    if (!idToken) return NextResponse.json({ error: "Missing idToken" }, { status: 400 });

    const decodedToken = await adminAuth.verifyIdToken(idToken);
    const { uid, email, name, picture } = decodedToken;

    if (!email) return NextResponse.json({ error: "Google account has no email" }, { status: 400 });

    await dbConnect();

    let user = await User.findOne({ authProviderId: uid });
    if (!user) {
      user = await User.create({
        name: name || "No Name",
        email,
        authProvider: "google",
        authProviderId: uid,
        profilePicture: picture,
        isVerified: true,
      });
    }

    // JWT token if needed
    const token = "GENERATE_YOUR_TOKEN_HERE";

    return NextResponse.json({
      message: "Login successful",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        profilePicture: user.profilePicture,
      },
      token,
    });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
  }
}
